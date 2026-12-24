package dnsaudit

import "testing"

func TestEvaluateSPFAcceptsSPFBehindCNAME(t *testing.T) {
	out := EvaluateSPF(SPFCheck{
		Label:         "rsend.auth.ideaven.biz.id",
		ExpectedCNAME: "rsend-apne1.forge.rmta.net",
		CNAMEs:        []string{"rsend-apne1.forge.rmta.net."},
		TargetTXT: map[string][]string{
			"rsend-apne1.forge.rmta.net": {"v=spf1 include:amazonses.com ~all"},
		},
	})
	if out.Status != Verified || out.Mode != "cname-spf" {
		t.Fatalf("SPF CNAME should verify via target TXT, got %+v", out)
	}
	if out.Record != "v=spf1 include:amazonses.com ~all" {
		t.Fatalf("unexpected SPF record %q", out.Record)
	}
}

func TestEvaluateSPFDetectsCNAMETargetMismatch(t *testing.T) {
	out := EvaluateSPF(SPFCheck{
		Label:         "send.auth.ideaven.biz.id",
		ExpectedCNAME: "send.forge.rmta.net",
		CNAMEs:        []string{"other.forge.rmta.net"},
		TargetTXT: map[string][]string{
			"other.forge.rmta.net": {"v=spf1 include:amazonses.com ~all"},
		},
	})
	if out.Status != Mismatch || out.Mode != "cname-mismatch" {
		t.Fatalf("wrong CNAME target must be mismatch, got %+v", out)
	}
}

func TestEvaluateSPFCNAMETargetWithoutSPFIsMissing(t *testing.T) {
	out := EvaluateSPF(SPFCheck{
		Label:         "send.auth.ideaven.biz.id",
		ExpectedCNAME: "send.forge.rmta.net",
		CNAMEs:        []string{"send.forge.rmta.net"},
		TargetTXT:     map[string][]string{"send.forge.rmta.net": {"unrelated=1"}},
	})
	if out.Status != Missing || out.Mode != "cname-missing-spf" {
		t.Fatalf("CNAME without SPF at target should be missing, got %+v", out)
	}
}

func TestEvaluateSPFDirectTXT(t *testing.T) {
	out := EvaluateSPF(SPFCheck{
		Label:   "send.auth.ideaven.biz.id",
		HostTXT: []string{"v=spf1 include:_spf.forge.rmta.net ~all"},
	})
	if out.Status != Verified || out.Mode != "txt-spf" {
		t.Fatalf("direct SPF TXT should verify, got %+v", out)
	}
}

func TestEvaluateSPFProxiedHiddenCNAMEIsUnverifiableNotMissing(t *testing.T) {
	out := EvaluateSPF(SPFCheck{
		Label:         "send.auth.ideaven.biz.id",
		ExpectedCNAME: "send.forge.rmta.net",
		ProxiedA:      []string{"104.21.6.69", "172.67.134.148"},
	})
	if out.Status != Unverifiable || out.Mode != "proxied-hidden-cname" {
		t.Fatalf("proxied CNAME must be unverifiable, got %+v", out)
	}
}

func TestEvaluateDMARCSubdomainRecordWins(t *testing.T) {
	out := EvaluateDMARC(DMARCCheck{
		Subdomain:    "auth.ideaven.biz.id",
		OrgDomain:    "ideaven.biz.id",
		SubdomainTXT: []string{"v=DMARC1; p=quarantine; rua=mailto:dmarc@ideaven.biz.id"},
		OrgTXT:       []string{"v=DMARC1; p=none;"},
	})
	if out.Status != Verified || out.Policy != "quarantine" || out.Source != "subdomain" {
		t.Fatalf("subdomain DMARC should win, got %+v", out)
	}
}

func TestEvaluateDMARCInheritsOrgPolicyWhenSubdomainMissing(t *testing.T) {
	out := EvaluateDMARC(DMARCCheck{
		Subdomain: "auth.ideaven.biz.id",
		OrgDomain: "ideaven.biz.id",
		OrgTXT:    []string{"v=DMARC1; p=none;"},
	})
	if out.Status != Inherited || out.Policy != "none" || out.Source != "org-domain" {
		t.Fatalf("expected inherited org DMARC, got %+v", out)
	}
}

func TestEvaluateDMARCNoInheritanceOutsideOrgBoundary(t *testing.T) {
	out := EvaluateDMARC(DMARCCheck{
		Subdomain: "notideaven.biz.id",
		OrgDomain: "ideaven.biz.id",
		OrgTXT:    []string{"v=DMARC1; p=reject;"},
	})
	if out.Status != Missing {
		t.Fatalf("unrelated domain must not inherit org DMARC, got %+v", out)
	}
	out = EvaluateDMARC(DMARCCheck{
		Subdomain: "ideaven.biz.id",
		OrgDomain: "ideaven.biz.id",
		OrgTXT:    []string{"v=DMARC1; p=reject;"},
	})
	if out.Status != Verified || out.Policy != "reject" {
		t.Fatalf("apex org DMARC is authoritative for the org domain itself, got %+v", out)
	}
}

func TestEvaluateDMARCMissingEverywhere(t *testing.T) {
	out := EvaluateDMARC(DMARCCheck{Subdomain: "auth.ideaven.biz.id", OrgDomain: "ideaven.biz.id"})
	if out.Status != Missing || out.Policy != "" {
		t.Fatalf("expected missing DMARC, got %+v", out)
	}
}

func TestDKIMStatus(t *testing.T) {
	if status, _ := DKIMStatus("resend._domainkey.auth.ideaven.biz.id", []string{"p=MIGfMA0G..."}); status != Verified {
		t.Fatalf("DKIM with public key should verify, got %s", status)
	}
	if status, _ := DKIMStatus("resend._domainkey.auth.ideaven.biz.id", nil); status != Missing {
		t.Fatalf("absent DKIM should be missing, got %s", status)
	}
}
