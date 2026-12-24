"use client";

import { useMemo, useRef, useState } from "react";
import { Info, Search, X } from "lucide-react";
import {
  KODULAR_CATEGORIES,
  type KodularCategory,
  type KodularItem,
} from "@/lib/project-model/kodular-catalog";
import { getDef } from "@/lib/project-model/registry";
import { usePaletteInsert } from "./palette-shared";
import { ImportExtensionDialog } from "./import-extension";

function matches(item: KodularItem, category: KodularCategory, query: string): boolean {
  return (
    item.name.toLowerCase().includes(query) ||
    item.type.toLowerCase().includes(query) ||
    category.label.toLowerCase().includes(query)
  );
}

/**
 * Kodular-style App palette: a category column (icon + name, like Kodular's
 * left list) and the selected category's components as rows (icon + name +
 * info dot), with subcategory headings (Layout → General/List/Navigation/Views,
 * Monetization → General/Advertising, LEGO → EV3/NXT).
 *
 * Rows that map to an implemented registry type are live: click adds to the
 * selected container, drag drops on the canvas. Catalog-only rows are
 * disabled and show their honest status in the info note.
 */
export function KodularPalette() {
  const { startDrag, endDrag, addTo } = usePaletteInsert();
  const [search, setSearch] = useState("");
  const [activeCategoryId, setActiveCategoryId] = useState<string>("ui");
  const [infoType, setInfoType] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importedName, setImportedName] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const query = search.trim().toLowerCase();
  const searching = query !== "";

  const results = useMemo(() => {
    if (!query) return [];
    return KODULAR_CATEGORIES.flatMap((category) =>
      category.groups.flatMap((g) =>
        g.items
          .filter((item) => matches(item, category, query))
          .map((item) => ({ category, item })),
      ),
    );
  }, [query]);

  const activeCategory =
    KODULAR_CATEGORIES.find((c) => c.id === activeCategoryId) ?? KODULAR_CATEGORIES[0]!;

  const renderRow = (item: KodularItem) => {
    const isImport = item.type === "__import-extension";
    const def = isImport ? undefined : getDef(item.type);
    const designed = Boolean(def?.designed);
    const live = Boolean(def) && !designed;
    const Icon = item.icon;
    const open = infoType === item.type;
    const reason =
      def?.designed ??
      def?.description ??
      `${item.name} — ready to add from the palette.`;
    return (
      <div key={item.type} className="ik-kpal-row-wrap">
        <div className="ik-kpal-row">
          <button
            type="button"
            data-palette-add={isImport ? undefined : item.type}
            draggable={live}
            onDragStart={(event) => {
              if (!live) {
                event.preventDefault();
                return;
              }
              startDrag(event, item.type);
            }}
            onDragEnd={endDrag}
            onClick={() => {
              if (isImport) setImportOpen(true);
              else if (live) addTo(item.type);
            }}
            aria-disabled={!live && !isImport ? true : undefined}
            title={
              isImport
                ? "Import extension (upload file)"
                : live
                  ? `Add “${item.name}” — or drag onto the canvas`
                  : `${item.name} — ${def?.designed ?? "not available yet"}`
            }
            className={`ik-kpal-item ${live ? "is-live" : ""} ${designed ? "is-designed" : ""}`}
          >
            <span className="ik-kpal-item-icon">
              <Icon size={15} />
            </span>
            <span className="ik-kpal-item-label">{item.name}</span>
          </button>
          {!isImport ? (
            <button
              type="button"
              className="ik-kpal-info"
              aria-label={`About ${item.name}`}
              aria-expanded={open}
              title={`About ${item.name}`}
              onClick={() => setInfoType(open ? null : item.type)}
            >
              <Info size={13} />
            </button>
          ) : null}
        </div>
        {open ? (
          <p className="ik-kpal-note" role="note">
            {reason}
            {designed ? <span className="ik-kpal-tag">Designed</span> : null}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <div
      className="ik-kpal"
      onKeyDown={(event) => {
        const tag = (event.target as HTMLElement).tagName;
        if (event.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
          event.preventDefault();
          searchRef.current?.focus();
        }
      }}
    >
      <div className="ik-kpal-search">
        <Search size={13} aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search components"
          aria-label="Search components"
          data-palette-search="true"
        />
        {search ? (
          <button
            type="button"
            className="ik-kpal-clear"
            aria-label="Clear search"
            onClick={() => {
              setSearch("");
              searchRef.current?.focus();
            }}
          >
            <X size={12} />
          </button>
        ) : null}
      </div>

      {importedName ? (
        <p className="ik-kpal-banner">
          ✓ “{importedName}” installed — its blocks appear in Blocks mode.
        </p>
      ) : null}

      <div className="ik-kpal-body">
        <nav className="ik-kpal-cats" aria-label="Component categories">
          {KODULAR_CATEGORIES.map((category) => {
            const Icon = category.icon;
            const active = !searching && category.id === activeCategory.id;
            return (
              <button
                key={category.id}
                type="button"
                data-palette-category={category.id}
                aria-current={active ? "true" : undefined}
                onClick={() => {
                  setSearch("");
                  setActiveCategoryId(category.id);
                  setInfoType(null);
                }}
                className={`ik-kpal-cat ${active ? "is-active" : ""}`}
              >
                <Icon size={15} />
                <span>{category.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="ik-kpal-items" role="region" aria-label={searching ? "Search results" : activeCategory.label}>
          {searching ? (
            results.length > 0 ? (
              <>
                <p className="ik-kpal-count">
                  {results.length} matching component{results.length === 1 ? "" : "s"}
                </p>
                {results.map(({ item }) => renderRow(item))}
              </>
            ) : (
              <p className="ik-kpal-empty">
                No components match “{search}”. Try a different search or browse categories.
              </p>
            )
          ) : (
            activeCategory.groups.map((g, index) => (
              <section key={`${activeCategory.id}-${g.label ?? index}`} className="ik-kpal-group">
                {g.label ? <h4 className="ik-kpal-group-title">{g.label}</h4> : null}
                {g.items.map((item) => renderRow(item))}
              </section>
            ))
          )}
        </div>
      </div>

      <p className="ik-kpal-hint">
        Click to add, drag to canvas, <kbd>/</kbd> to search.
      </p>

      {importOpen ? (
        <ImportExtensionDialog
          onClose={() => setImportOpen(false)}
          onImported={(name) => {
            setImportOpen(false);
            setImportedName(name);
          }}
        />
      ) : null}
    </div>
  );
}
