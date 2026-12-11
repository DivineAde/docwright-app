package domain

import (
	"slices"
	"testing"
)

func TestTransitions(t *testing.T) {
	for _, c := range []struct {
		from, to Status
		ok       bool
	}{{Ready, Sent, true}, {Sent, Completed, true}, {Completed, Voided, false}, {Declined, Sent, false}, {Processing, Sent, false}, {Draft, Completed, false}} {
		if (Transition(c.from, c.to) == nil) != c.ok {
			t.Errorf("%s -> %s", c.from, c.to)
		}
	}
}

func TestPlan(t *testing.T) {
	p := func(id, role string, order int, required, done bool) Participant {
		return Participant{id, role, order, required, done}
	}
	cases := []struct {
		name     string
		in       []Participant
		active   []string
		finished bool
	}{
		{"sequential", []Participant{p("a", "signer", 1, true, false), p("b", "signer", 2, true, false)}, []string{"a"}, false},
		{"advances", []Participant{p("a", "signer", 1, true, true), p("b", "signer", 2, true, false)}, []string{"b"}, false},
		{"parallel", []Participant{p("a", "signer", 1, true, false), p("b", "signer", 1, true, false), p("c", "signer", 2, true, false)}, []string{"a", "b"}, false},
		{"approval first", []Participant{p("m", "approver", 1, true, false), p("a", "signer", 2, true, false)}, []string{"m"}, false},
		{"cc never blocks", []Participant{p("a", "signer", 1, true, true), p("c", "cc", 1, true, false)}, nil, true},
		{"optional never blocks", []Participant{p("a", "signer", 1, true, true), p("o", "signer", 1, false, false)}, nil, true},
		{"optional stays active", []Participant{p("o", "signer", 1, false, false), p("a", "signer", 2, true, false)}, []string{"o", "a"}, false},
	}
	for _, c := range cases {
		active, finished := Plan(c.in)
		if finished != c.finished || !slices.Equal(active, c.active) {
			t.Errorf("%s: got %v %v", c.name, active, finished)
		}
	}
}
