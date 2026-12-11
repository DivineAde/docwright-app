// Package pdf validates uploads, stamps completed fields and renders certificates.
//
// Field geometry is normalised to the page as a reader sees it (crop box applied,
// rotation applied), origin at the top left, each value in [0,1]. This matches
// the viewport that PDF.js renders, so placement is independent of zoom.
package pdf

import (
	"bytes"
	_ "embed"
	"errors"
	"fmt"
	"image/png"
	"io"
	"strconv"

	"github.com/go-pdf/fpdf"
	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
)

//go:embed fonts/DejaVuSans.ttf
var fontRegular []byte

//go:embed fonts/DejaVuSans-Bold.ttf
var fontBold []byte

const (
	MaxBytes = 25 << 20
	MaxPages = 200
)

var (
	ErrNotPDF    = errors.New("the file is not a PDF")
	ErrEncrypted = errors.New("password-protected or encrypted PDFs are not supported")
	ErrInvalid   = errors.New("the PDF structure is damaged or unsupported")
	ErrTooLarge  = fmt.Errorf("the file exceeds %d MB or %d pages", MaxBytes>>20, MaxPages)
)

// Page is the displayed size of a page in PDF points.
type Page struct {
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

func conf() *model.Configuration {
	c := model.NewDefaultConfiguration()
	c.ValidationMode = model.ValidationRelaxed
	return c
}

func init() { api.DisableConfigDir() }

// Inspect validates content (not the declared type) and returns page sizes.
func Inspect(data []byte) (pages []Page, err error) {
	if len(data) > MaxBytes {
		return nil, ErrTooLarge
	}
	if !bytes.HasPrefix(data, []byte("%PDF-")) {
		return nil, ErrNotPDF
	}
	// The parser can panic on hostile input; treat that as an invalid file.
	defer func() {
		if recover() != nil {
			pages, err = nil, ErrInvalid
		}
	}()
	if bytes.Contains(data, []byte("/Encrypt")) {
		return nil, ErrEncrypted
	}
	ctx, err := api.ReadValidateAndOptimize(bytes.NewReader(data), conf())
	if err != nil {
		return nil, ErrInvalid
	}
	if ctx.PageCount < 1 || ctx.PageCount > MaxPages {
		return nil, ErrTooLarge
	}
	bounds, err := ctx.PageBoundaries(nil)
	if err != nil {
		return nil, ErrInvalid
	}
	for _, b := range bounds {
		r := b.CropBox()
		if r == nil {
			return nil, ErrInvalid
		}
		w, h := r.Width(), r.Height()
		if rot := ((b.Rot % 360) + 360) % 360; rot == 90 || rot == 270 {
			w, h = h, w
		}
		pages = append(pages, Page{Width: w, Height: h})
	}
	return pages, nil
}

// Stamp is one value to draw. Exactly one of Text or PNG is used.
type Stamp struct {
	Page       int
	X, Y, W, H float64
	Text       string
	PNG        []byte
	Multiline  bool
}

func newDoc(size fpdf.SizeType) *fpdf.Fpdf {
	f := fpdf.NewCustom(&fpdf.InitType{UnitStr: "pt", Size: size})
	f.SetMargins(0, 0, 0)
	f.SetAutoPageBreak(false, 0)
	f.AddUTF8FontFromBytes("dv", "", fontRegular)
	f.AddUTF8FontFromBytes("dv", "B", fontBold)
	return f
}

// overlay renders the stamps of one page on a transparent page of the same size.
func overlay(p Page, stamps []Stamp) ([]byte, error) {
	f := newDoc(fpdf.SizeType{Wd: p.Width, Ht: p.Height})
	f.AddPageFormat("P", fpdf.SizeType{Wd: p.Width, Ht: p.Height})
	for i, s := range stamps {
		x, y, w, h := s.X*p.Width, s.Y*p.Height, s.W*p.Width, s.H*p.Height
		if len(s.PNG) > 0 {
			cfg, err := png.DecodeConfig(bytes.NewReader(s.PNG))
			if err != nil || cfg.Width == 0 || cfg.Height == 0 {
				return nil, errors.New("invalid signature image")
			}
			scale := min(w/float64(cfg.Width), h/float64(cfg.Height))
			iw, ih := float64(cfg.Width)*scale, float64(cfg.Height)*scale
			name := "img" + strconv.Itoa(i)
			opt := fpdf.ImageOptions{ImageType: "PNG"}
			f.RegisterImageOptionsReader(name, opt, bytes.NewReader(s.PNG))
			f.ImageOptions(name, x+(w-iw)/2, y+(h-ih)/2, iw, ih, false, opt, 0, "")
			continue
		}
		size := min(12.0, h*0.7)
		if s.Multiline {
			size = 10
		}
		f.SetTextColor(15, 23, 42)
		f.ClipRect(x, y, w, h, false)
		f.SetFont("dv", "", size)
		if s.Multiline {
			f.SetXY(x, y)
			f.MultiCell(w, size*1.25, s.Text, "", "L", false)
		} else {
			// Shrink long values so that nothing is silently cut off.
			for size > 5 && f.GetStringWidth(s.Text) > w-4 {
				size -= 0.5
				f.SetFontSize(size)
			}
			f.Text(x+2, y+h/2+size*0.35, s.Text)
		}
		f.ClipEnd()
	}
	var out bytes.Buffer
	if err := f.Output(&out); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// Apply draws the stamps onto a copy of the original document.
func Apply(original []byte, pages []Page, stamps []Stamp) (result []byte, err error) {
	defer func() {
		if r := recover(); r != nil {
			result, err = nil, fmt.Errorf("stamping failed: %v", r)
		}
	}()
	byPage := map[int][]Stamp{}
	for _, s := range stamps {
		if s.Page < 1 || s.Page > len(pages) {
			return nil, fmt.Errorf("field refers to page %d of %d", s.Page, len(pages))
		}
		byPage[s.Page] = append(byPage[s.Page], s)
	}
	marks := map[int]*model.Watermark{}
	for n, list := range byPage {
		ov, err := overlay(pages[n-1], list)
		if err != nil {
			return nil, err
		}
		wm, err := api.PDFWatermarkForReadSeeker(bytes.NewReader(ov), 1, "pos:c, off:0 0, scale:1 abs, rot:0", true, false, 1)
		if err != nil {
			return nil, err
		}
		marks[n] = wm
	}
	if len(marks) == 0 {
		return original, nil
	}
	var out bytes.Buffer
	var in io.ReadSeeker = bytes.NewReader(original)
	if err := api.AddWatermarksMap(in, &out, marks, conf()); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// Section is a titled list of label/value rows on the certificate.
type Section struct {
	Title string
	Rows  [][2]string
}

// Certificate renders the completion certificate.
func Certificate(title string, sections []Section) ([]byte, error) {
	size := fpdf.SizeType{Wd: 595.28, Ht: 841.89}
	f := newDoc(size)
	f.SetMargins(48, 48, 48)
	f.SetAutoPageBreak(true, 48)
	f.AddPage()
	f.SetFillColor(255, 210, 63)
	f.Rect(0, 0, size.Wd, 10, "F")
	f.SetTextColor(20, 33, 61)
	f.SetFont("dv", "B", 20)
	f.MultiCell(0, 26, "Certificate of completion", "", "L", false)
	f.SetFont("dv", "", 11)
	f.MultiCell(0, 16, title, "", "L", false)
	for _, s := range sections {
		f.Ln(14)
		f.SetFont("dv", "B", 12)
		f.MultiCell(0, 18, s.Title, "B", "L", false)
		f.Ln(4)
		for _, r := range s.Rows {
			f.SetFont("dv", "B", 8)
			y := f.GetY()
			page := f.PageNo()
			f.MultiCell(130, 12, r[0], "", "L", false)
			after := f.GetY()
			if f.PageNo() == page {
				f.SetXY(180, y)
			} else {
				f.SetXY(180, 48)
				y = 48
			}
			f.SetFont("dv", "", 8)
			f.MultiCell(size.Wd-228, 12, r[1], "", "L", false)
			if after > f.GetY() && f.PageNo() == page {
				f.SetY(after)
			}
			f.SetX(48)
		}
	}
	var out bytes.Buffer
	err := f.Output(&out)
	return out.Bytes(), err
}
