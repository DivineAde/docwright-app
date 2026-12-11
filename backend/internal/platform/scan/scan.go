// Package scan checks uploads for malware using the ClamAV INSTREAM protocol.
package scan

import (
	"context"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"strings"
	"time"
)

type Scanner interface {
	// Scan returns the signature name when the content is infected.
	Scan(ctx context.Context, data []byte) (infected string, err error)
}

// None performs no scan. Configuration forbids it in production.
type None struct{}

func (None) Scan(context.Context, []byte) (string, error) { return "", nil }

type ClamAV struct{ Addr string }

func (c ClamAV) Scan(ctx context.Context, data []byte) (string, error) {
	d := net.Dialer{Timeout: 10 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", c.Addr)
	if err != nil {
		return "", err
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(2 * time.Minute))
	if _, err := conn.Write([]byte("zINSTREAM\x00")); err != nil {
		return "", err
	}
	for len(data) > 0 {
		n := min(len(data), 64*1024)
		var size [4]byte
		binary.BigEndian.PutUint32(size[:], uint32(n))
		if _, err := conn.Write(append(size[:], data[:n]...)); err != nil {
			return "", err
		}
		data = data[n:]
	}
	if _, err := conn.Write([]byte{0, 0, 0, 0}); err != nil {
		return "", err
	}
	reply, err := io.ReadAll(io.LimitReader(conn, 4096))
	if err != nil {
		return "", err
	}
	s := strings.TrimRight(string(reply), "\x00\n")
	switch {
	case strings.HasSuffix(s, "OK"):
		return "", nil
	case strings.HasSuffix(s, "FOUND"):
		return strings.TrimSuffix(strings.TrimPrefix(s, "stream: "), " FOUND"), nil
	}
	return "", fmt.Errorf("unexpected scanner reply: %q", s)
}
