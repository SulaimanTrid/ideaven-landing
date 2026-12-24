package project

import "encoding/json"

// StripModelSecrets removes credentials that legacy Batch 2 models may still
// carry in component props. Yandex Translate now authenticates on the server,
// so an apiKey stored in a Project IR is stale and must never round-trip to a
// client, publication, or export.
func StripModelSecrets(m *Model) {
	if m == nil {
		return
	}
	for si := range m.Screens {
		stripComponentSecrets(m.Screens[si].Components)
	}
}

func stripComponentSecrets(components []Component) {
	for i := range components {
		component := &components[i]
		if component.Type == "yandex-translate" && component.Props != nil {
			delete(component.Props, "apiKey")
		}
		stripComponentSecrets(component.Children)
	}
}

// SanitizeModelSecretsJSON removes the same legacy credentials from a raw
// model document. It preserves the original bytes when nothing changes or the
// document cannot be parsed.
func SanitizeModelSecretsJSON(raw []byte) []byte {
	if len(raw) == 0 {
		return raw
	}
	var doc map[string]any
	if err := json.Unmarshal(raw, &doc); err != nil {
		return raw
	}
	changed := sanitizeScreensJSON(doc)
	if !changed {
		return raw
	}
	out, err := json.Marshal(doc)
	if err != nil {
		return raw
	}
	return out
}

func sanitizeScreensJSON(doc map[string]any) bool {
	screens, ok := doc["screens"].([]any)
	if !ok {
		return false
	}
	changed := false
	for _, rawScreen := range screens {
		screen, ok := rawScreen.(map[string]any)
		if !ok {
			continue
		}
		components, ok := screen["components"].([]any)
		if !ok {
			continue
		}
		if sanitizeComponentsJSON(components) {
			changed = true
		}
	}
	return changed
}

func sanitizeComponentsJSON(components []any) bool {
	changed := false
	for _, rawComponent := range components {
		component, ok := rawComponent.(map[string]any)
		if !ok {
			continue
		}
		if component["type"] == "yandex-translate" {
			if props, ok := component["props"].(map[string]any); ok {
				if _, exists := props["apiKey"]; exists {
					delete(props, "apiKey")
					changed = true
				}
			}
		}
		if children, ok := component["children"].([]any); ok {
			if sanitizeComponentsJSON(children) {
				changed = true
			}
		}
	}
	return changed
}
