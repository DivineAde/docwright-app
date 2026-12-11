// Package domain holds the document lifecycle. It has no infrastructure imports.
package domain

import "fmt"

type Status string

const (
	Draft           Status = "draft"
	UploadPending   Status = "upload_pending"
	Processing      Status = "processing"
	Ready           Status = "ready"
	Sent            Status = "sent"
	PartiallySigned Status = "partially_signed"
	Completed       Status = "completed"
	Declined        Status = "declined"
	Voided          Status = "voided"
	Expired         Status = "expired"
	Failed          Status = "failed"
	Archived        Status = "archived"
)

var transitions = map[Status][]Status{
	Draft:           {UploadPending, Archived},
	UploadPending:   {Processing, Failed, Archived},
	Processing:      {Ready, Failed},
	Ready:           {Sent, Archived},
	Sent:            {PartiallySigned, Completed, Declined, Voided, Expired},
	PartiallySigned: {Completed, Declined, Voided, Expired},
	Completed:       {Archived},
	Declined:        {Archived},
	Voided:          {Archived},
	Expired:         {Archived},
	Failed:          {Archived},
}

func CanTransition(from, to Status) bool {
	for _, s := range transitions[from] {
		if s == to {
			return true
		}
	}
	return false
}

func Transition(from, to Status) error {
	if !CanTransition(from, to) {
		return fmt.Errorf("document cannot move from %s to %s", from, to)
	}
	return nil
}

// InSigning reports whether recipients may currently act.
func (s Status) InSigning() bool { return s == Sent || s == PartiallySigned }

// Participant is the workflow view of a recipient.
type Participant struct {
	ID       string
	Role     string // signer, approver, cc
	Order    int
	Required bool
	Done     bool
}

// Plan returns who may act now and whether the workflow is finished.
//
// Recipients sharing an order act in parallel; the next order opens once every
// required, non-copy recipient of the earlier orders has finished. Optional
// recipients are invited with their order but never block.
func Plan(ps []Participant) (active []string, finished bool) {
	current := 0
	for _, p := range ps {
		if p.Role != "cc" && p.Required && !p.Done && (current == 0 || p.Order < current) {
			current = p.Order
		}
	}
	if current == 0 {
		return nil, true
	}
	for _, p := range ps {
		if p.Role != "cc" && !p.Done && p.Order <= current {
			active = append(active, p.ID)
		}
	}
	return active, false
}
