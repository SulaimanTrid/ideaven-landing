// Package dnsaudit evaluates Resend sender-domain DNS records from raw lookup
// results. It is pure (no network) so the rules are unit-testable and the live
// audit only feeds it real answers.
package dnsaudit

import (
	"sort"
	"strings"
)

// Status is the outcome of one DNS check.
type Status string

const (
	// Verified means the expected record exists and matches.
	Verified Status = "verified"
	// Missing means no record exists where one is required.
	Missing Status = "missing"
	// Mismatch means a record exists but points to the wrong place or value.
	Mismatch Status = "mismatch"
	// Inherited means the policy comes from an organisational fallback
	// (DMARC policy discovery for a subdomain).
	Inherited Status = "inherited"
	// Unverifiable means public lookups cannot decide the answer, for example
	// a CNAME hidden behind a proxy/flattened A record.
	Unverifiable Status = "unverifiable"
)

// SPFCheck holds the raw DNS answers for one sender label (for example
// rsend.auth.ideaven.biz.id).
type SPFCheck struct {
	// Label is the queried host, e.g. "rsend.auth.ideaven.biz.id".
	Label string
	// ExpectedCNAME is the target given by the provider dashboard, e.g.
	// "rsend-apne1.forge.rmta.net".
	ExpectedCNAME string
	// CNAMEs are the observed CNAME targets at Label (empty when NODATA).
	CNAMEs []string
	// HostTXT are TXT records directly at Label.
	HostTXT []string
	// TargetTXT maps a CNAME target to the TXT records found at that target.
	TargetTXT map[string][]string
	// ProxiedA are A records returned for Label when the CNAME lookup had no
	// answer. A non-empty list usually means a proxied/flattened CNAME whose
	// target is hidden from public resolvers.
	ProxiedA []string
}

// SPFOutcome is the classification of one SPF check.
type SPFOutcome struct {
	Status Status
	// Mode is the record shape that satisfied or failed the check:
	// "cname-spf", "txt-spf", "cname-mismatch", "cname-missing-spf",
	// "proxied-hidden-cname", "missing".
	Mode   string
	Record string
	Reason string
}

// EvaluateSPF classifies SPF for one Resend sender label. Resend can publish
// SPF as a CNAME to a provider target that carries the v=spf1 TXT record, so
// an absent TXT at the label itself is not proof that SPF is missing.
func EvaluateSPF(c SPFCheck) SPFOutcome {
	expected := normalizeTarget(c.ExpectedCNAME)
	cnames := normalizeTargets(c.CNAMEs)

	if len(cnames) > 0 {
		if expected != "" && !containsTarget(cnames, expected) {
			return SPFOutcome{
				Status: Mismatch,
				Mode:   "cname-mismatch",
				Reason: "CNAME target " + strings.Join(cnames, ", ") + " does not match expected " + expected,
			}
		}
		for _, target := range cnames {
			if record, ok := findSPF(c.TargetTXT[target]); ok {
				return SPFOutcome{
					Status: Verified,
					Mode:   "cname-spf",
					Record: record,
					Reason: "SPF TXT found at CNAME target " + target,
				}
			}
		}
		return SPFOutcome{
			Status: Missing,
			Mode:   "cname-missing-spf",
			Reason: "CNAME exists but no v=spf1 TXT was found at the target",
		}
	}

	if record, ok := findSPF(c.HostTXT); ok {
		return SPFOutcome{
			Status: Verified,
			Mode:   "txt-spf",
			Record: record,
			Reason: "SPF TXT found directly at host",
		}
	}

	if len(c.ProxiedA) > 0 {
		return SPFOutcome{
			Status: Unverifiable,
			Mode:   "proxied-hidden-cname",
			Reason: "host resolves to " + strings.Join(c.ProxiedA, ", ") + "; CNAME target is hidden by proxy/flattening",
		}
	}

	return SPFOutcome{
		Status: Missing,
		Mode:   "missing",
		Reason: "no CNAME or SPF TXT record found",
	}
}

// DMARCCheck holds DMARC TXT answers for a subdomain and its organisational
// domain. An empty slice means the name had no TXT record (NODATA/NXDOMAIN).
type DMARCCheck struct {
	Subdomain    string
	OrgDomain    string
	SubdomainTXT []string
	OrgTXT       []string
}

// DMARCOutcome is the classification of a DMARC check.
type DMARCOutcome struct {
	Status Status
	Policy string
	// Source is "subdomain", "org-domain", or "".
	Source string
	Record string
	Reason string
}

// EvaluateDMARC applies DMARC policy discovery (RFC 7489 §6.6.3): the record
// at _dmarc.<subdomain> wins; when it is absent, a valid organisational
// domain record is inherited. Inheritance only applies to real subdomains.
func EvaluateDMARC(c DMARCCheck) DMARCOutcome {
	if record, policy, ok := findDMARC(c.SubdomainTXT); ok {
		return DMARCOutcome{
			Status: Verified,
			Policy: policy,
			Source: "subdomain",
			Record: record,
			Reason: "DMARC record published for subdomain",
		}
	}

	if isSubdomainOf(c.Subdomain, c.OrgDomain) {
		if record, policy, ok := findDMARC(c.OrgTXT); ok {
			return DMARCOutcome{
				Status: Inherited,
				Policy: policy,
				Source: "org-domain",
				Record: record,
				Reason: "no subdomain DMARC; organisational DMARC inherited via policy discovery",
			}
		}
	} else if normalizeTarget(c.Subdomain) == normalizeTarget(c.OrgDomain) {
		// The queried host is the organisational domain itself, not a
		// subdomain: its own record is authoritative, never inherited.
		if record, policy, ok := findDMARC(c.OrgTXT); ok {
			return DMARCOutcome{
				Status: Verified,
				Policy: policy,
				Source: "org-domain",
				Record: record,
				Reason: "DMARC record published for the organisational domain",
			}
		}
	}

	return DMARCOutcome{
		Status: Missing,
		Reason: "no DMARC record for subdomain or organisational domain",
	}
}

// DKIMStatus reports whether a DKIM TXT record with a public key exists.
func DKIMStatus(name string, txt []string) (Status, string) {
	for _, value := range txt {
		trimmed := strings.TrimSpace(strings.Trim(value, `"`))
		if strings.Contains(trimmed, "p=") && !strings.Contains(trimmed, "p=;") {
			return Verified, trimmed
		}
	}
	return Missing, ""
}

func findSPF(records []string) (string, bool) {
	for _, value := range records {
		trimmed := strings.TrimSpace(strings.Trim(value, `"`))
		if strings.HasPrefix(strings.ToLower(trimmed), "v=spf1") {
			return trimmed, true
		}
	}
	return "", false
}

func findDMARC(records []string) (record, policy string, ok bool) {
	for _, value := range records {
		trimmed := strings.TrimSpace(strings.Trim(value, `"`))
		if !strings.HasPrefix(strings.ToUpper(trimmed), "V=DMARC1") {
			continue
		}
		return trimmed, dmarcPolicy(trimmed), true
	}
	return "", "", false
}

// dmarcPolicy extracts the p= tag value (default "none" when absent).
func dmarcPolicy(record string) string {
	for _, tag := range strings.Split(record, ";") {
		key, value, found := strings.Cut(tag, "=")
		if !found {
			continue
		}
		if strings.EqualFold(strings.TrimSpace(key), "p") {
			return strings.ToLower(strings.TrimSpace(value))
		}
	}
	return "none"
}

func normalizeTarget(target string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(target)), ".")
}

func normalizeTargets(targets []string) []string {
	out := make([]string, 0, len(targets))
	for _, target := range targets {
		if normalized := normalizeTarget(target); normalized != "" {
			out = append(out, normalized)
		}
	}
	sort.Strings(out)
	return out
}

func containsTarget(targets []string, expected string) bool {
	for _, target := range targets {
		if target == expected {
			return true
		}
	}
	return false
}

func isSubdomainOf(subdomain, orgDomain string) bool {
	sub := normalizeTarget(subdomain)
	org := normalizeTarget(orgDomain)
	if sub == "" || org == "" || sub == org {
		return false
	}
	return strings.HasSuffix(sub, "."+org)
}
