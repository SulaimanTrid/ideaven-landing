package build

import (
	"regexp"
	"strings"
)

// allowedPackages is the allowlist of package specifiers a project may depend
// on. Anything outside it is rejected — untrusted projects can never trigger
// an arbitrary package installation. The runtime builtins are always allowed.
var allowedPackages = map[string]bool{
	"react":             true,
	"react-dom":         true,
	"@ideaven/runtime":  true,
	"zustand":           true,
	"clsx":              true,
	"nanoid":            true,
}

const (
	maxDependencies = 64
	maxNameLen      = 64
)

var versionRe = regexp.MustCompile(`^[A-Za-z0-9._+\-^~*x|<>=\s]+$`)

// Resolver applies the dependency allowlist with a bounded, cached pass. It
// never installs anything and never loops unboundedly — the input set is
// finite and capped.
type Resolver struct {
	cache map[string]bool
}

// NewResolver builds a Resolver.
func NewResolver() *Resolver {
	return &Resolver{cache: map[string]bool{}}
}

// Resolve validates the requested dependency set. It returns the accepted
// specifiers and any issues (rejections are errors).
func (r *Resolver) Resolve(deps map[string]bool) ([]string, []Issue) {
	var accepted []string
	var issues []Issue
	seen := 0
	for name := range deps {
		seen++
		if seen > maxDependencies {
			issues = append(issues, Issue{
				Stage: StateResolvingDeps, Severity: SeverityError, Code: CodeDependencyRejected,
				Message: "The project declares too many dependencies.",
			})
			break
		}
		if len(name) == 0 || len(name) > maxNameLen {
			issues = append(issues, Issue{
				Stage: StateResolvingDeps, Severity: SeverityError, Code: CodeDependencyRejected,
				Message: "A dependency name is empty or too long.",
			})
			continue
		}
		if !allowedPackages[name] && !builtinModules[name] {
			issues = append(issues, Issue{
				Stage: StateResolvingDeps, Severity: SeverityError, Code: CodeDependencyRejected,
				Message: "A requested package is not on the allowlist and cannot be installed.",
			})
			continue
		}
		if r.cache[name] {
			continue
		}
		r.cache[name] = true
		accepted = append(accepted, name)
	}
	return accepted, issues
}

// validVersion reports whether a version string is well-formed.
func validVersion(v string) bool {
	return v == "" || versionRe.MatchString(strings.TrimSpace(v))
}