// IDEAVEN custom Blockly blocks, toolbox, theme, and JavaScript generators.
//
// This module is framework-free: it receives the dynamically-imported Blockly
// namespace and JavaScript generator so it never touches the DOM at import
// time (SSR-safe). Every custom block has a matching generator that emits
// deterministic, valid JavaScript against the sandbox `Ideaven` runtime API
// (see blockly-preview.ts). Built-in Blockly blocks come from the official
// `blockly/blocks` library loaded with the core package.
//
// Organization (Batch 7.4.4): blocks are grouped into four logical sections —
// common events, app UI, 2D game, and 3D game. Block `type` identifiers are
// STABLE (stored workspaces reference them); only user-facing labels/tooltips
// are localized (id/en). Every block here maps to a real runtime operation
// the renderer reads — no fake blocks.

import type * as BlocklyNS from "blockly";
import type * as JSModule from "blockly/javascript";

type BlocklyModule = typeof BlocklyNS;
type Generator = (typeof JSModule)["javascriptGenerator"];

/** Workspace schema version stored inside the serialized document. */
export const BLOCKLY_SCHEMA_VERSION = 1;

const VIOLET = "#8f7bff";
const MINT = "#46e3b4";
const AMBER = "#ffb454";
const SKY = "#58c7f0";
const ROSE = "#ff7d9c";

/** Builds a 16x16 inline SVG data URI for a Blockly block/category icon. */
function blockIcon(path: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Inline SVG icons for Blockly block categories — matches each category's
 * colour so blocks are visually grouped in the flyout and toolbox. */
const ICON_EVENTS = blockIcon("M12 6v6m0 0l3-3m-3 3l3-3", VIOLET);      // play triangle
const ICON_UI = blockIcon("M3 5h18v14H3z", MINT);                         // layout box
const ICON_NAV = blockIcon("M5 12h14m0 0l-4-4m4 4l-4 4", SKY);           // arrows
const ICON_DATA = blockIcon("M12 2l-9 5 9 5 9-5-9-5z", ROSE);            // diamond
const ICON_GAME_LOGIC = blockIcon("M9 12l2 2 4-4", AMBER);               // arrow target
const ICON_GAME_OBJECTS = blockIcon("M5 5h14v14H5z", MINT);              // sprite box
const ICON_3D_OBJECTS = blockIcon("M4 8l8-4 8 4v8l-8 4-8-4V8Zm8 12V12", SKY);  // cube
const ICON_CAMERA = blockIcon("M4 8h3.2l1.3-2h6.9l1.3 2H20", SKY);       // camera
const ICON_LIGHTING = blockIcon("M12 3v2m0 14v2M3 12h2m14 0h2M12 8a4 4 0 1 1 0 8", SKY);  // sun
const ICON_PHYSICS = blockIcon("M13 2L3 14l9 1-4 12 13-1-4-12z", AMBER); // bolt
const ICON_STORAGE = blockIcon("M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2", MINT);  // disk
const ICON_CONNECTIVITY = blockIcon("M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5", SKY);  // globe
const ICON_MEDIA = blockIcon("M9 18V5l12-2v13", AMBER);                  // play
const ICON_LOGIC = blockIcon("M9 12l2 2 4-4m-6 0l2-2-4-4", "#f2c94c");   // logic diamond
const ICON_LOOPS = blockIcon("M12 4v16m0-16L6 8m6 0l6 6", "#46e3b4");    // loop arrow
const ICON_MATH = blockIcon("M12 6V4m0 2v12m-6 4h12m-6 4l6-6", "#58c7f0"); // sigma
const ICON_TEXT = blockIcon("M10 20H4m0 0h10m-10 0V4m0 0l6 6m0 0L4 10", "#a3e635"); // text A
const ICON_LISTS = blockIcon("M3 12h18M3 6h18M3 18h18", "#60a5fa");      // list lines
const ICON_VARIABLES = blockIcon("M19 12H5m14 0-2 2m2-2 2 2M5 12l2 2m-2 2l2-2", "#ff7d9c"); // variable x
const ICON_FUNCTIONS = blockIcon("M12 6V4m0 2v12m-6 4h12m-6 4l6-6", "#e879f9"); // function

type Locale = "id" | "en";

/** Localized string helper: Indonesian when the active locale is "id". */
function t(locale: Locale | undefined, en: string, id: string): string {
  return locale === "id" ? id : en;
}

/** Event choices for the generic Blockly event block: [value, EN label, ID label]. */
export const IDEAVEN_EVENT_OPTIONS: ReadonlyArray<readonly [string, string, string]> = [
  ["initialize", "App starts", "Aplikasi mulai"],
  ["click", "Clicked", "Diklik"],
  ["change", "Changed", "Berubah"],
  ["enter", "Enter pressed", "Enter ditekan"],
  ["itemClick", "Item clicked", "Item diklik"],
  ["timer", "Timer", "Timer"],
  ["location", "Location changed", "Lokasi berubah"],
  ["shake", "Shaken", "Digoyang"],
  ["touch", "Touched", "Disentuh"],
  ["refresh", "Refreshed", "Disegarkan"],
  ["close", "Closed", "Ditutup"],
  ["tabChange", "Tab changed", "Tab berubah"],
  ["pageChange", "Page changed", "Halaman berubah"],
  ["toggle", "Toggled", "Diubah"] ,
  ["load", "Loaded", "Selesai dimuat"],
  ["done", "Done", "Selesai"],
  ["play", "Played", "Diputar"],
  ["pause", "Paused", "Dijeda"],
  ["ended", "Ended", "Berakhir"],
  ["error", "Error", "Kesalahan"],
  ["collide", "Collided", "Bertabrakan"],
];

/** Register every IDEAVEN custom block + generator. Idempotent. */
export function defineIdeavenBlocks(Blockly: BlocklyModule, gen: Generator, locale?: string): void {
  const loc: Locale = locale === "id" ? "id" : "en";
  const defs = Blockly.Blocks as unknown as Record<string, any>;
  const generators = gen.forBlock as unknown as Record<string, (b: any, g: Generator) => string | [string, number]>;

  // ===================================================================
  // COMMON — Events (all project types)
  // ===================================================================
  defs["ideaven_on_start"] = {
    init() {
      this.appendStatementInput("DO").setCheck(null);
      this.setColour(VIOLET);
      this.setTooltip(t(loc, "Runs when the application starts.", "Berjalan saat aplikasi dimulai."));
      this.setHelpUrl("");
      this.setPreviousStatement(false);
      this.setNextStatement(false);
    },
  };
  generators["ideaven_on_start"] = (_b, g) => {
    const body = g.statementToCode(_b, "DO");
    return `Ideaven.onStart(() => {\n${body}});\n`;
  };

  defs["ideaven_on_click"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "on", "pada")).appendField(new Blockly.FieldTextInput("goBtn"), "COMPONENT").appendField(t(loc, "click", "klik"));
      this.appendStatementInput("DO").setCheck(null);
      this.setColour(VIOLET);
      this.setTooltip(t(loc, "Runs when a component is clicked.", "Berjalan saat sebuah komponen diklik."));
      this.setPreviousStatement(false);
      this.setNextStatement(false);
    },
  };
  generators["ideaven_on_click"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const body = g.statementToCode(b, "DO");
    return `Ideaven.onClick(${id}, () => {\n${body}});\n`;
  };

  defs["ideaven_on_key"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "when key", "saat tombol"))
        .appendField(
          new Blockly.FieldDropdown([
            [t(loc, "Right arrow", "Panah kanan"), "ArrowRight"],
            [t(loc, "Left arrow", "Panah kiri"), "ArrowLeft"],
            [t(loc, "Up arrow", "Panah atas"), "ArrowUp"],
            [t(loc, "Down arrow", "Panah bawah"), "ArrowDown"],
            [t(loc, "Space", "Spasi"), " "],
          ]),
          "KEY",
        )
        .appendField(t(loc, "pressed", "ditekan"));
      this.appendStatementInput("DO").setCheck(null);
      this.setColour(VIOLET);
      this.setTooltip(t(loc, "Runs when a keyboard key is pressed.", "Berjalan saat tombol keyboard ditekan."));
      this.setPreviousStatement(false);
      this.setNextStatement(false);
    },
  };
  generators["ideaven_on_key"] = (b, g) => {
    const key = g.quote_(b.getFieldValue("KEY"));
    const body = g.statementToCode(b, "DO");
    return `Ideaven.onKey(${key}, () => {\n${body}});\n`;
  };

  // Generic component/screen event block: covers every event the app runtime
  // emits (change, itemClick, tabChange, pageChange, toggle, close, refresh,
  // load, done, enter, timer, location, shake, touch, plus initialize).
  defs["ideaven_on_event"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "when", "saat"))
        .appendField(new Blockly.FieldTextInput("goBtn"), "COMPONENT")
        .appendField(
          new Blockly.FieldDropdown(
            IDEAVEN_EVENT_OPTIONS.map(([value, en, id]) => [t(loc, en, id), value])
          ),
          "EVENT",
        );
      this.appendStatementInput("DO").setCheck(null);
      this.setColour(VIOLET);
      this.setTooltip(t(loc, "Runs when a component event fires (leave the component empty for screen events).", "Berjalan saat event komponen terjadi (kosongkan komponen untuk event layar)."));
      this.setPreviousStatement(false);
      this.setNextStatement(false);
    },
  };
  generators["ideaven_on_event"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT") || "");
    const event = g.quote_(b.getFieldValue("EVENT") || "click");
    const body = g.statementToCode(b, "DO");
    return `Ideaven.onEvent(${id}, ${event}, () => {\n${body}});\n`;
  };

  // ===================================================================
  // APP — UI / Navigation / Data (web "app" projects)
  // ===================================================================
  defs["ideaven_set_text"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set property", "atur properti"))
        .appendField(new Blockly.FieldTextInput("appTitle"), "COMPONENT")
        .appendField(new Blockly.FieldTextInput("text"), "PROPERTY");
      this.appendValueInput("VALUE").appendField(t(loc, "to", "ke"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Changes a property (text, label, value, visible…) of a component.", "Mengubah properti (text, label, value, visible…) sebuah komponen."));
    },
  };
  generators["ideaven_set_text"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const prop = g.quote_(b.getFieldValue("PROPERTY") || "text");
    const value = g.valueToCode(b, "VALUE", 0) || "''";
    return `Ideaven.setProperty(${id}, ${prop}, ${value});\n`;
  };

  defs["ideaven_navigate"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "navigate to", "navigasi ke"))
        .appendField(new Blockly.FieldTextInput("main"), "SCREEN");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Switches to another screen.", "Berpindah ke layar lain."));
    },
  };
  generators["ideaven_navigate"] = (b, g) => {
    const screen = g.quote_(b.getFieldValue("SCREEN"));
    return `Ideaven.navigate(${screen});\n`;
  };

  // ===================================================================
  // 2D GAME — objects, logic, movement (game projects)
  // ===================================================================
  defs["ideaven_change_score"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "change score by", "ubah skor sebesar"))
        .appendField(new Blockly.FieldNumber(1, -1e9, 1e9, 1), "BY");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Adds to the game score.", "Menambah skor permainan."));
    },
  };
  generators["ideaven_change_score"] = (b, g) => {
    const by = Number(b.getFieldValue("BY")) || 0;
    return `Ideaven.changeScore(${by});\n`;
  };

  defs["ideaven_set_score"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set score to", "atur skor ke"))
        .appendField(new Blockly.FieldNumber(0, -1e9, 1e9, 1), "VALUE");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Sets the game score to an absolute value.", "Mengatur skor permainan ke nilai tertentu."));
    },
  };
  generators["ideaven_set_score"] = (b, g) => {
    const value = Number(b.getFieldValue("VALUE")) || 0;
    return `Ideaven.setScore(${value});\n`;
  };

  defs["ideaven_get_score"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "get score", "dapatkan skor"));
      this.setOutput(true, "Number");
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Reads the current game score.", "Membaca skor permainan saat ini."));
    },
  };
  generators["ideaven_get_score"] = (_b, g) => [`Ideaven.getScore()`, 0];

  defs["ideaven_set_position"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set position of", "atur posisi"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT")
        .appendField(t(loc, "to x", "ke x"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "X")
        .appendField(t(loc, "y", "y"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "Y");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Places a game object at an absolute position.", "Menempatkan objek permainan pada posisi absolut."));
    },
  };
  generators["ideaven_set_position"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const x = Number(b.getFieldValue("X")) || 0;
    const y = Number(b.getFieldValue("Y")) || 0;
    return `Ideaven.setPosition(${id}, ${x}, ${y});\n`;
  };

  defs["ideaven_set_visible"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set", "atur"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(
          new Blockly.FieldDropdown([
            [t(loc, "visible", "terlihat"), "true"],
            [t(loc, "hidden", "tersembunyi"), "false"],
          ]),
          "VALUE",
        );
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Shows or hides a game object.", "Menampilkan atau menyembunyikan objek permainan."));
    },
  };
  generators["ideaven_set_visible"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const visible = b.getFieldValue("VALUE") === "true";
    return `Ideaven.setVisible(${id}, ${visible});\n`;
  };

  defs["ideaven_set_rotation"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set rotation of", "atur rotasi"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(new Blockly.FieldNumber(0, -36000, 36000, 1), "DEG")
        .appendField(t(loc, "degrees", "derajat"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Rotates a game object (degrees).", "Memutar objek permainan (derajat)."));
    },
  };
  generators["ideaven_set_rotation"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const deg = Number(b.getFieldValue("DEG")) || 0;
    return `Ideaven.setRotation(${id}, ${deg});\n`;
  };

  defs["ideaven_set_size"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set size of", "atur ukuran"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT")
        .appendField(t(loc, "to w", "ke w"))
        .appendField(new Blockly.FieldNumber(40, 1, 100000, 1), "W")
        .appendField(t(loc, "h", "h"))
        .appendField(new Blockly.FieldNumber(40, 1, 100000, 1), "H");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Resizes a game object.", "Mengubah ukuran objek permainan."));
    },
  };
  generators["ideaven_set_size"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const w = Number(b.getFieldValue("W")) || 1;
    const h = Number(b.getFieldValue("H")) || 1;
    return `Ideaven.setSize(${id}, ${w}, ${h});\n`;
  };

  defs["ideaven_set_color"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set color of", "atur warna"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(new Blockly.FieldTextInput("#46e3b4"), "COLOR");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Changes a game object's color (hex).", "Mengubah warna objek permainan (hex)."));
    },
  };
  generators["ideaven_set_color"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const color = g.quote_(b.getFieldValue("COLOR"));
    return `Ideaven.setColor(${id}, ${color});\n`;
  };

  defs["ideaven_move"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "move", "gerakkan"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT")
        .appendField(t(loc, "by x", "sebesar x"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "X")
        .appendField(t(loc, "y", "y"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "Y");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Moves a game object by an offset.", "Menggerakkan objek permainan sebesar offset."));
    },
  };
  generators["ideaven_move"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const x = Number(b.getFieldValue("X")) || 0;
    const y = Number(b.getFieldValue("Y")) || 0;
    return `Ideaven.move(${id}, ${x}, ${y});\n`;
  };

  // ===================================================================
  // 3D GAME — objects, transform, camera, lighting (3d projects)
  // ===================================================================
  defs["ideaven_set_position3"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set position of", "atur posisi"))
        .appendField(new Blockly.FieldTextInput("Cube"), "COMPONENT")
        .appendField(t(loc, "to x", "ke x"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "X")
        .appendField(t(loc, "y", "y"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "Y")
        .appendField(t(loc, "z", "z"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "Z");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Sets a 3D object's world position.", "Mengatur posisi dunia objek 3D."));
    },
  };
  generators["ideaven_set_position3"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const x = Number(b.getFieldValue("X")) || 0;
    const y = Number(b.getFieldValue("Y")) || 0;
    const z = Number(b.getFieldValue("Z")) || 0;
    return `Ideaven.setPosition3(${id}, ${x}, ${y}, ${z});\n`;
  };

  defs["ideaven_set_rotation3"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set rotation of", "atur rotasi"))
        .appendField(new Blockly.FieldTextInput("Cube"), "COMPONENT")
        .appendField(t(loc, "to rx", "ke rx"))
        .appendField(new Blockly.FieldNumber(0, -36000, 36000, 1), "RX")
        .appendField(t(loc, "ry", "ry"))
        .appendField(new Blockly.FieldNumber(0, -36000, 36000, 1), "RY")
        .appendField(t(loc, "rz", "rz"))
        .appendField(new Blockly.FieldNumber(0, -36000, 36000, 1), "RZ");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Sets a 3D object's rotation (degrees).", "Mengatur rotasi objek 3D (derajat)."));
    },
  };
  generators["ideaven_set_rotation3"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const rx = Number(b.getFieldValue("RX")) || 0;
    const ry = Number(b.getFieldValue("RY")) || 0;
    const rz = Number(b.getFieldValue("RZ")) || 0;
    return `Ideaven.setRotation3(${id}, ${rx}, ${ry}, ${rz});\n`;
  };

  defs["ideaven_set_scale3"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set scale of", "atur skala"))
        .appendField(new Blockly.FieldTextInput("Cube"), "COMPONENT")
        .appendField(t(loc, "to sx", "ke sx"))
        .appendField(new Blockly.FieldNumber(1, 0.1, 100, 0.1), "SX")
        .appendField(t(loc, "sy", "sy"))
        .appendField(new Blockly.FieldNumber(1, 0.1, 100, 0.1), "SY")
        .appendField(t(loc, "sz", "sz"))
        .appendField(new Blockly.FieldNumber(1, 0.1, 100, 0.1), "SZ");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Sets a 3D object's scale.", "Mengatur skala objek 3D."));
    },
  };
  generators["ideaven_set_scale3"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const sx = Number(b.getFieldValue("SX")) || 1;
    const sy = Number(b.getFieldValue("SY")) || 1;
    const sz = Number(b.getFieldValue("SZ")) || 1;
    return `Ideaven.setScale3(${id}, ${sx}, ${sy}, ${sz});\n`;
  };

  // Logic Graph lowering target: 2D sprite velocity (px/s), applied each frame
  // by the scene loop. Also available in the Blocks toolbox for game projects.
  defs["ideaven_set_velocity"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set velocity of", "atur kecepatan"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT");
      this.appendValueInput("VX").setCheck("Number").appendField(t(loc, "speed x", "kecepatan x"));
      this.appendValueInput("VY").setCheck("Number").appendField(t(loc, "speed y", "kecepatan y"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Sets a sprite's 2D velocity in pixels per second.", "Mengatur kecepatan 2D sprite dalam piksel per detik."));
    },
  };
  generators["ideaven_set_velocity"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const vx = g.valueToCode(b, "VX", 0) || "0";
    const vy = g.valueToCode(b, "VY", 0) || "0";
    return `Ideaven.setVelocity(${id}, ${vx}, ${vy});\n`;
  };

  defs["ideaven_multiply"] = {
    init() {
      this.appendValueInput("A").setCheck("Number");
      this.appendValueInput("B").setCheck("Number").appendField("×");
      this.setInputsInline(true);
      this.setOutput(true, "Number");
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Multiplies two numbers.", "Mengalikan dua angka."));
    },
  };
  generators["ideaven_multiply"] = (b, g) => {
    const a = g.valueToCode(b, "A", 0) || "0";
    const bCode = g.valueToCode(b, "B", 0) || "0";
    return [`(${a} * ${bCode})`, 0];
  };

  defs["ideaven_greater_than"] = {
    init() {
      this.appendValueInput("A").setCheck("Number");
      this.appendValueInput("B").setCheck("Number").appendField(">");
      this.setInputsInline(true);
      this.setOutput(true, "Boolean");
      this.setColour(AMBER);
      this.setTooltip(t(loc, "True when the first number is greater than the second.", "Benar jika angka pertama lebih besar dari yang kedua."));
    },
  };
  generators["ideaven_greater_than"] = (b, g) => {
    const a = g.valueToCode(b, "A", 0) || "0";
    const bCode = g.valueToCode(b, "B", 0) || "0";
    return [`(${a} > ${bCode})`, 0];
  };

  defs["ideaven_move3"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "move", "gerakkan"))
        .appendField(new Blockly.FieldTextInput("Cube"), "COMPONENT")
        .appendField(t(loc, "by x", "sebesar x"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "X")
        .appendField(t(loc, "y", "y"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "Y")
        .appendField(t(loc, "z", "z"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "Z");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Moves a 3D object by an offset.", "Menggerakkan objek 3D sebesar offset."));
    },
  };
  generators["ideaven_move3"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const x = Number(b.getFieldValue("X")) || 0;
    const y = Number(b.getFieldValue("Y")) || 0;
    const z = Number(b.getFieldValue("Z")) || 0;
    return `Ideaven.move3(${id}, ${x}, ${y}, ${z});\n`;
  };

  defs["ideaven_set_visible3"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set", "atur"))
        .appendField(new Blockly.FieldTextInput("Cube"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(
          new Blockly.FieldDropdown([
            [t(loc, "visible", "terlihat"), "true"],
            [t(loc, "hidden", "tersembunyi"), "false"],
          ]),
          "VALUE",
        );
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Shows or hides a 3D object.", "Menampilkan atau menyembunyikan objek 3D."));
    },
  };
  generators["ideaven_set_visible3"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const visible = b.getFieldValue("VALUE") === "true";
    return `Ideaven.setVisible3(${id}, ${visible});\n`;
  };

  defs["ideaven_set_color3"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set color of", "atur warna"))
        .appendField(new Blockly.FieldTextInput("Cube"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(new Blockly.FieldTextInput("#58c7f0"), "COLOR");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Changes a 3D object's material color (hex).", "Mengubah warna material objek 3D (hex)."));
    },
  };
  generators["ideaven_set_color3"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const color = g.quote_(b.getFieldValue("COLOR"));
    return `Ideaven.setColor3(${id}, ${color});\n`;
  };

  defs["ideaven_set_camera_position"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set camera position to x", "atur posisi kamera ke x"))
        .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "X")
        .appendField(t(loc, "y", "y"))
        .appendField(new Blockly.FieldNumber(2.2, -1e6, 1e6, 0.1), "Y")
        .appendField(t(loc, "z", "z"))
        .appendField(new Blockly.FieldNumber(6, -1e6, 1e6, 0.1), "Z");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Moves the scene camera.", "Menggerakkan kamera adegan."));
    },
  };
  generators["ideaven_set_camera_position"] = (b, g) => {
    const x = Number(b.getFieldValue("X")) || 0;
    const y = Number(b.getFieldValue("Y")) || 0;
    const z = Number(b.getFieldValue("Z")) || 0;
    return `Ideaven.setCameraPosition(${x}, ${y}, ${z});\n`;
  };

  defs["ideaven_set_camera_fov"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set camera fov to", "atur fov kamera ke"))
        .appendField(new Blockly.FieldNumber(60, 10, 170, 1), "FOV");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Changes the scene camera field of view.", "Mengubah sudut pandang kamera adegan."));
    },
  };
  generators["ideaven_set_camera_fov"] = (b, g) => {
    const fov = Number(b.getFieldValue("FOV")) || 60;
    return `Ideaven.setCameraFov(${fov});\n`;
  };

  defs["ideaven_set_light_intensity"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set light intensity of", "atur intensitas cahaya"))
        .appendField(new Blockly.FieldTextInput("Light"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(new Blockly.FieldNumber(1, 0, 5, 0.1), "VALUE");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Changes a 3D light's intensity (0–5).", "Mengubah intensitas cahaya 3D (0–5)."));
    },
  };
  generators["ideaven_set_light_intensity"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const value = Number(b.getFieldValue("VALUE")) || 0;
    return `Ideaven.setLightIntensity(${id}, ${value});\n`;
  };

  defs["ideaven_set_light_color"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set light color of", "atur warna cahaya"))
        .appendField(new Blockly.FieldTextInput("Light"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(new Blockly.FieldTextInput("#ffd9a0"), "COLOR");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Changes a 3D light's color (hex).", "Mengubah warna cahaya 3D (hex)."));
    },
  };
  generators["ideaven_set_light_color"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const color = g.quote_(b.getFieldValue("COLOR"));
    return `Ideaven.setLightColor(${id}, ${color});\n`;
  };

  defs["ideaven_set_light_enabled"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set light", "atur cahaya"))
        .appendField(new Blockly.FieldTextInput("Light"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(
          new Blockly.FieldDropdown([
            [t(loc, "on", "aktif"), "true"],
            [t(loc, "off", "nonaktif"), "false"],
          ]),
          "VALUE",
        );
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Enables or disables a 3D light.", "Mengaktifkan atau menonaktifkan cahaya 3D."));
    },
  };
  generators["ideaven_set_light_enabled"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const enabled = b.getFieldValue("VALUE") === "true";
    return `Ideaven.setLightEnabled(${id}, ${enabled});\n`;
  };

  // ===================================================================
  // Variables (shared by game + 3d toolboxes)
  // ===================================================================
  defs["ideaven_set_var"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set variable", "atur variabel"))
        .appendField(new Blockly.FieldTextInput("score"), "NAME")
        .appendField(t(loc, "to", "ke"))
        .appendField(new Blockly.FieldNumber(0, -1e9, 1e9, 1), "VALUE");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(ROSE);
      this.setTooltip(t(loc, "Stores a value in a named variable.", "Menyimpan nilai ke variabel bernama."));
    },
  };
  generators["ideaven_set_var"] = (b, g) => {
    const name = g.quote_(b.getFieldValue("NAME"));
    const value = Number(b.getFieldValue("VALUE")) || 0;
    return `Ideaven.setVar(${name}, ${value});\n`;
  };

  defs["ideaven_get_var"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "get variable", "dapatkan variabel"))
        .appendField(new Blockly.FieldTextInput("score"), "NAME");
      this.setOutput(true, null);
      this.setColour(ROSE);
      this.setTooltip(t(loc, "Reads the value of a named variable.", "Membaca nilai variabel bernama."));
    },
  };
  generators["ideaven_get_var"] = (b, g) => {
    const name = g.quote_(b.getFieldValue("NAME"));
    return [`Ideaven.getVar(${name})`, 0];
  };

  // ===================================================================
  // Batch 7.4.6 — Storage / Connectivity / Media commands.
  // These emit Ideaven.* calls that the sandbox shim forwards to the REAL
  // runtime over the validated bridge (runtime-bridge.ts). Getters that must
  // return synchronously stay in the canonical Blocks mode; the sandbox
  // cannot read parent state inline, so no fake getter blocks are exposed.
  // ===================================================================
  defs["ideaven_tinydb_store"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "TinyDB save", "TinyDB simpan")).appendField(new Blockly.FieldTextInput("key"), "KEY");
      this.appendValueInput("VALUE").setCheck(null).appendField(t(loc, "as", "sebagai"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Persists a value on this device (per project).", "Menyimpan nilai di perangkat ini (per proyek)."));
    },
  };
  generators["ideaven_tinydb_store"] = (b, g) => {
    const key = g.quote_(b.getFieldValue("KEY"));
    const value = g.valueToCode(b, "VALUE", 0) || "0";
    return `Ideaven.tinydbStore(${key}, ${value});\n`;
  };

  defs["ideaven_tinydb_delete"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "TinyDB delete", "TinyDB hapus")).appendField(new Blockly.FieldTextInput("key"), "KEY");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Deletes one stored value.", "Menghapus satu nilai tersimpan."));
    },
  };
  generators["ideaven_tinydb_delete"] = (b, g) => {
    const key = g.quote_(b.getFieldValue("KEY"));
    return `Ideaven.tinydbDelete(${key});\n`;
  };

  defs["ideaven_tinydb_clear"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "TinyDB clear all", "TinyDB bersihkan semua"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Clears this project's stored values.", "Membersihkan nilai tersimpan proyek ini."));
    },
  };
  generators["ideaven_tinydb_clear"] = () => `Ideaven.tinydbClear();\n`;

  defs["ideaven_web_get"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "Web get", "Web ambil")).appendField(new Blockly.FieldTextInput("https://api.example.com/data"), "URL");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Performs a real HTTP GET (CORS applies).", "Melakukan HTTP GET nyata (CORS berlaku)."));
    },
  };
  generators["ideaven_web_get"] = (b, g) => {
    const url = g.quote_(b.getFieldValue("URL"));
    return `Ideaven.webGet(${url});\n`;
  };

  defs["ideaven_web_post"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "Web post", "Web kirim")).appendField(new Blockly.FieldTextInput("https://api.example.com/data"), "URL");
      this.appendValueInput("BODY").setCheck(null).appendField(t(loc, "body", "isi"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(SKY);
      this.setTooltip(t(loc, "Performs a real HTTP POST (CORS applies).", "Melakukan HTTP POST nyata (CORS berlaku)."));
    },
  };
  generators["ideaven_web_post"] = (b, g) => {
    const url = g.quote_(b.getFieldValue("URL"));
    const body = g.valueToCode(b, "BODY", 0) || `""`;
    return `Ideaven.webPost(${url}, ${body});\n`;
  };

  defs["ideaven_player_command"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "Player", "Pemutar"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT")
        .appendField(
          new Blockly.FieldDropdown([
            [t(loc, "play", "putar"), "play"],
            [t(loc, "pause", "jeda"), "pause"],
            [t(loc, "stop", "hentikan"), "stop"],
          ]),
          "CMD",
        );
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Controls real media playback.", "Mengontrol pemutaran media nyata."));
    },
  };
  generators["ideaven_player_command"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const cmd = g.quote_(b.getFieldValue("CMD"));
    return `Ideaven.playerCommand(${id}, ${cmd});\n`;
  };

  defs["ideaven_player_volume"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "Player", "Pemutar"))
        .appendField(new Blockly.FieldTextInput("player"), "COMPONENT")
        .appendField(t(loc, "volume", "volume"))
        .appendField(new Blockly.FieldNumber(100, 0, 100, 1), "VOLUME");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Sets playback volume (0-100).", "Mengatur volume pemutaran (0-100)."));
    },
  };
  generators["ideaven_player_volume"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const vol = Number(b.getFieldValue("VOLUME")) || 0;
    return `Ideaven.playerCommand(${id}, 'volume', ${vol});\n`;
  };

  defs["ideaven_file_download"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "File download", "Berkas unduh")).appendField(new Blockly.FieldTextInput("note.txt"), "NAME");
      this.appendValueInput("CONTENT").setCheck(null).appendField(t(loc, "content", "isi"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(VIOLET);
      this.setTooltip(t(loc, "Downloads text content as a file.", "Mengunduh isi teks sebagai berkas."));
    },
  };
  generators["ideaven_file_download"] = (b, g) => {
    const name = g.quote_(b.getFieldValue("NAME"));
    const content = g.valueToCode(b, "CONTENT", 0) || `""`;
    return `Ideaven.fileDownload(${name}, ${content});\n`;
  };

  defs["ideaven_file_read"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "File read text", "Berkas baca teks"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Opens the file picker (needs a user click) and reads a text file.", "Membuka pemilih berkas (perlu klik pengguna) dan membaca berkas teks."));
    },
  };
  generators["ideaven_file_read"] = () => `Ideaven.fileReadText();\n`;

  // ---- CloudDB ---------------------------------------------------------------
  const cloudStmt = (name: string, en: string, id: string, tipEn: string, tipId: string) => {
    defs[name] = {
      init() {
        this.appendDummyInput().appendField(t(loc, en, id));
        this.setPreviousStatement(true);
        this.setNextStatement(true);
        this.setColour(AMBER);
        this.setTooltip(t(loc, tipEn, tipId));
      },
    };
  };
  cloudStmt("ideaven_clouddb_subscribe", "CloudDB subscribe", "CloudDB berlangganan", "Subscribes to the project's CloudDB change feed.", "Berlangganan ke umpan perubahan CloudDB proyek.");
  generators["ideaven_clouddb_subscribe"] = () => `Ideaven.clouddbSubscribe();\n`;
  cloudStmt("ideaven_clouddb_unsubscribe", "CloudDB unsubscribe", "CloudDB berhenti langganan", "Closes the CloudDB change feed.", "Menutup umpan perubahan CloudDB.");
  generators["ideaven_clouddb_unsubscribe"] = () => `Ideaven.clouddbUnsubscribe();\n`;

  // ===================================================================
  // 3D PHYSICS (Batch 7.4.8) — forces, impulses, velocity, materials.
  // Every block maps to a REAL PhysicsWorld operation via the bridge.
  // ===================================================================
  const physVec3 = (name: string, en: string, id: string, tipEn: string, tipId: string, call: string) => {
    defs[name] = {
      init() {
        this.appendDummyInput()
          .appendField(t(loc, en, id))
          .appendField(new Blockly.FieldTextInput("Cube"), "COMPONENT")
          .appendField(t(loc, "x", "x"))
          .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "X")
          .appendField(t(loc, "y", "y"))
          .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "Y")
          .appendField(t(loc, "z", "z"))
          .appendField(new Blockly.FieldNumber(0, -1e6, 1e6, 1), "Z");
        this.setPreviousStatement(true);
        this.setNextStatement(true);
        this.setColour(AMBER);
        this.setTooltip(t(loc, tipEn, tipId));
      },
    };
    generators[name] = (b, g) => {
      const id = g.quote_(b.getFieldValue("COMPONENT"));
      const x = Number(b.getFieldValue("X")) || 0;
      const y = Number(b.getFieldValue("Y")) || 0;
      const z = Number(b.getFieldValue("Z")) || 0;
      return `Ideaven.${call}(${id}, ${x}, ${y}, ${z});\n`;
    };
  };
  physVec3("ideaven_apply_force3", "apply force to", "terapkan gaya ke", "Applies a continuous force to a dynamic 3D body.", "Menerapkan gaya kontinu ke benda 3D dinamis.", "applyForce3");
  physVec3("ideaven_apply_impulse3", "apply impulse to", "terapkan impuls ke", "Applies an instantaneous impulse to a dynamic 3D body.", "Menerapkan impuls seketika ke benda 3D dinamis.", "applyImpulse3");
  physVec3("ideaven_set_velocity3", "set velocity of", "atur kecepatan", "Sets a dynamic 3D body's velocity directly.", "Mengatur kecepatan benda 3D dinamis secara langsung.", "setVelocity3");
  const physScalar = (name: string, en: string, id: string, lo: number, hi: number, tipEn: string, tipId: string, call: string) => {
    defs[name] = {
      init() {
        this.appendDummyInput()
          .appendField(t(loc, en, id))
          .appendField(new Blockly.FieldTextInput("Cube"), "COMPONENT")
          .appendField(new Blockly.FieldNumber((lo + hi) / 2, lo, hi, 0.01), "VALUE");
        this.setPreviousStatement(true);
        this.setNextStatement(true);
        this.setColour(AMBER);
        this.setTooltip(t(loc, tipEn, tipId));
      },
    };
    generators[name] = (b, g) => {
      const id = g.quote_(b.getFieldValue("COMPONENT"));
      const v = Number(b.getFieldValue("VALUE")) || 0;
      return `Ideaven.${call}(${id}, ${v});\n`;
    };
  };
  physScalar("ideaven_set_mass3", "set mass of", "atur massa", 0.01, 10000, "Sets a dynamic body's mass (kg).", "Mengatur massa benda dinamis (kg).", "setMass3");
  physScalar("ideaven_set_friction3", "set friction of", "atur gesekan", 0, 1, "Sets a body's contact friction (0..1).", "Mengatur gesekan kontak benda (0..1).", "setFriction3");
  physScalar("ideaven_set_restitution3", "set restitution of", "atur restitusi", 0, 1, "Sets a body's bounciness (0..1).", "Mengatur kekenyalan benda (0..1).", "setRestitution3");
  defs["ideaven_set_gravity3"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set world gravity to", "atur gravitasi dunia ke"))
        .appendField(t(loc, "x", "x"))
        .appendField(new Blockly.FieldNumber(0, -100, 100, 0.1), "X")
        .appendField(t(loc, "y", "y"))
        .appendField(new Blockly.FieldNumber(-9.81, -100, 100, 0.1), "Y")
        .appendField(t(loc, "z", "z"))
        .appendField(new Blockly.FieldNumber(0, -100, 100, 0.1), "Z");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Sets the scene's gravity vector.", "Mengatur vektor gravitasi adegan."));
    },
  };
  generators["ideaven_set_gravity3"] = (b, g) => {
    const x = Number(b.getFieldValue("X")) || 0;
    const y = Number(b.getFieldValue("Y")) || 0;
    const z = Number(b.getFieldValue("Z")) || 0;
    return `Ideaven.setGravity3(${x}, ${y}, ${z});\n`;
  };

  defs["ideaven_clouddb_store"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "CloudDB store", "CloudDB simpan"));
      this.appendValueInput("KEY").setCheck("String").appendField(t(loc, "key", "kunci"));
      this.appendValueInput("VALUE").appendField(t(loc, "value", "nilai"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Stores a value in the project's CloudDB (owner-scoped).", "Menyimpan nilai ke CloudDB proyek (bercakupan pemilik)."));
    },
  };
  generators["ideaven_clouddb_store"] = (b, g) =>
    `Ideaven.clouddbStore(${g.valueToCode(b, "KEY", 0) || `""`}, ${g.valueToCode(b, "VALUE", 0) || "null"});\n`;

  defs["ideaven_clouddb_get"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "CloudDB get", "CloudDB ambil"));
      this.appendValueInput("KEY").setCheck("String").appendField(t(loc, "key", "kunci"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Reads a value from CloudDB; the result lands on the component.", "Membaca nilai dari CloudDB; hasilnya mendarat di komponen."));
    },
  };
  generators["ideaven_clouddb_get"] = (b, g) => `Ideaven.clouddbGet(${g.valueToCode(b, "KEY", 0) || `""`});\n`;

  defs["ideaven_clouddb_delete"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "CloudDB delete", "CloudDB hapus"));
      this.appendValueInput("KEY").setCheck("String").appendField(t(loc, "key", "kunci"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Deletes a key from CloudDB.", "Menghapus kunci dari CloudDB."));
    },
  };
  generators["ideaven_clouddb_delete"] = (b, g) => `Ideaven.clouddbDelete(${g.valueToCode(b, "KEY", 0) || `""`});\n`;

  defs["ideaven_clouddb_has"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "CloudDB has", "CloudDB punya"));
      this.appendValueInput("KEY").setCheck("String").appendField(t(loc, "key", "kunci"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Checks whether a key exists in CloudDB.", "Memeriksa apakah kunci ada di CloudDB."));
    },
  };
  generators["ideaven_clouddb_has"] = (b, g) => `Ideaven.clouddbHas(${g.valueToCode(b, "KEY", 0) || `""`});\n`;

  // ---- WebDB ---------------------------------------------------------------
  defs["ideaven_webdb_read"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "WebDB read", "WebDB baca"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Reads from your configured WebDB endpoint.", "Membaca dari titik akhir WebDB yang dikonfigurasi."));
    },
  };
  generators["ideaven_webdb_read"] = () => `Ideaven.webdbRead();\n`;
  defs["ideaven_webdb_write"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "WebDB write", "WebDB tulis"));
      this.appendValueInput("DATA").appendField(t(loc, "data", "data"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(AMBER);
      this.setTooltip(t(loc, "Writes data to your configured WebDB endpoint.", "Menulis data ke titik akhir WebDB yang dikonfigurasi."));
    },
  };
  generators["ideaven_webdb_write"] = (b, g) => `Ideaven.webdbWrite(${g.valueToCode(b, "DATA", 0) || "null"});\n`;

  // ---- Bluetooth Client ----------------------------------------------------
  const btStmt = (name: string, en: string, id: string, gen: string, tipEn: string, tipId: string) => {
    defs[name] = {
      init() {
        this.appendDummyInput().appendField(t(loc, en, id));
        this.setPreviousStatement(true);
        this.setNextStatement(true);
        this.setColour(195);
        this.setTooltip(t(loc, tipEn, tipId));
      },
    };
    generators[name] = () => gen;
  };
  btStmt("ideaven_bt_request", "Bluetooth request device", "Bluetooth minta perangkat", `Ideaven.btRequest();\n`, "Opens the Web Bluetooth device picker (needs a user click).", "Membuka pemilih perangkat Web Bluetooth (perlu klik pengguna).");
  btStmt("ideaven_bt_connect", "Bluetooth connect", "Bluetooth hubungkan", `Ideaven.btConnect();\n`, "Connects GATT to the requested device.", "Menghubungkan GATT ke perangkat yang diminta.");
  btStmt("ideaven_bt_disconnect", "Bluetooth disconnect", "Bluetooth putuskan", `Ideaven.btDisconnect();\n`, "Disconnects the device.", "Memutuskan perangkat.");
  btStmt("ideaven_bt_server_start", "Bluetooth Server start", "Bluetooth Server mulai", `Ideaven.btServerStart();\n`, "Starts advertising (native runtime only; not in the browser).", "Mulai iklan (hanya runtime native; tidak di browser).");

  defs["ideaven_bt_read"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "Bluetooth read", "Bluetooth baca"));
      this.appendValueInput("SERVICE").setCheck("String").appendField(t(loc, "service", "layanan"));
      this.appendValueInput("CHAR").setCheck("String").appendField(t(loc, "char", "karakteristik"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(195);
      this.setTooltip(t(loc, "Reads a GATT characteristic.", "Membaca karakteristik GATT."));
    },
  };
  generators["ideaven_bt_read"] = (b, g) =>
    `Ideaven.btRead(${g.valueToCode(b, "SERVICE", 0) || `""`}, ${g.valueToCode(b, "CHAR", 0) || `""`});\n`;

  defs["ideaven_bt_write"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "Bluetooth write", "Bluetooth tulis"));
      this.appendValueInput("SERVICE").setCheck("String").appendField(t(loc, "service", "layanan"));
      this.appendValueInput("CHAR").setCheck("String").appendField(t(loc, "char", "karakteristik"));
      this.appendValueInput("VALUE").appendField(t(loc, "value", "nilai"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(195);
      this.setTooltip(t(loc, "Writes a GATT characteristic.", "Menulis karakteristik GATT."));
    },
  };
  generators["ideaven_bt_write"] = (b, g) =>
    `Ideaven.btWrite(${g.valueToCode(b, "SERVICE", 0) || `""`}, ${g.valueToCode(b, "CHAR", 0) || `""`}, ${g.valueToCode(b, "VALUE", 0) || `""`});\n`;

  defs["ideaven_bt_subscribe"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "Bluetooth subscribe", "Bluetooth berlangganan"));
      this.appendValueInput("SERVICE").setCheck("String").appendField(t(loc, "service", "layanan"));
      this.appendValueInput("CHAR").setCheck("String").appendField(t(loc, "char", "karakteristik"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(195);
      this.setTooltip(t(loc, "Subscribes to characteristic notifications.", "Berlangganan notifikasi karakteristik."));
    },
  };
  generators["ideaven_bt_subscribe"] = (b, g) =>
    `Ideaven.btSubscribe(${g.valueToCode(b, "SERVICE", 0) || `""`}, ${g.valueToCode(b, "CHAR", 0) || `""`});\n`;

  defs["ideaven_bt_unsubscribe"] = {
    init() {
      this.appendDummyInput().appendField(t(loc, "Bluetooth unsubscribe", "Bluetooth berhenti langganan"));
      this.appendValueInput("SERVICE").setCheck("String").appendField(t(loc, "service", "layanan"));
      this.appendValueInput("CHAR").setCheck("String").appendField(t(loc, "char", "karakteristik"));
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(195);
      this.setTooltip(t(loc, "Unsubscribes characteristic notifications.", "Berhenti langganan notifikasi karakteristik."));
    },
  };
  generators["ideaven_bt_unsubscribe"] = (b, g) =>
    `Ideaven.btUnsubscribe(${g.valueToCode(b, "SERVICE", 0) || `""`}, ${g.valueToCode(b, "CHAR", 0) || `""`});\n`;

  // ===================================================================
  // Block icons — every custom block gets a small category-themed icon
  // prepended to its first input row. FieldImage is decorative only and does
  // not participate in Blockly serialization, so workspace JSON is unchanged.
  // ===================================================================
  const BLOCK_CATEGORY_ICON: Record<string, string> = {
    // Events
    ideaven_on_start: ICON_EVENTS,
    ideaven_on_click: ICON_EVENTS,
    ideaven_on_key: ICON_EVENTS,
    ideaven_on_event: ICON_EVENTS,
    // UI / Navigation / Data
    ideaven_set_text: ICON_UI,
    ideaven_navigate: ICON_NAV,
    ideaven_set_var: ICON_DATA,
    ideaven_get_var: ICON_DATA,
    // Game Logic
    ideaven_change_score: ICON_GAME_LOGIC,
    ideaven_set_score: ICON_GAME_LOGIC,
    ideaven_get_score: ICON_GAME_LOGIC,
    // Game Objects
    ideaven_move: ICON_GAME_OBJECTS,
    ideaven_set_position: ICON_GAME_OBJECTS,
    ideaven_set_rotation: ICON_GAME_OBJECTS,
    ideaven_set_size: ICON_GAME_OBJECTS,
    ideaven_set_color: ICON_GAME_OBJECTS,
    ideaven_set_visible: ICON_GAME_OBJECTS,
    // 3D Objects
    ideaven_set_position3: ICON_3D_OBJECTS,
    ideaven_set_rotation3: ICON_3D_OBJECTS,
    ideaven_set_scale3: ICON_3D_OBJECTS,
    ideaven_move3: ICON_3D_OBJECTS,
    ideaven_set_color3: ICON_3D_OBJECTS,
    ideaven_set_visible3: ICON_3D_OBJECTS,
    // Camera
    ideaven_set_camera_position: ICON_CAMERA,
    ideaven_set_camera_fov: ICON_CAMERA,
    // Lighting
    ideaven_set_light_intensity: ICON_LIGHTING,
    ideaven_set_light_color: ICON_LIGHTING,
    ideaven_set_light_enabled: ICON_LIGHTING,
    // Physics
    ideaven_set_gravity3: ICON_PHYSICS,
    ideaven_apply_force3: ICON_PHYSICS,
    ideaven_apply_impulse3: ICON_PHYSICS,
    ideaven_set_velocity3: ICON_PHYSICS,
    ideaven_set_mass3: ICON_PHYSICS,
    ideaven_set_friction3: ICON_PHYSICS,
    ideaven_set_restitution3: ICON_PHYSICS,
    // Storage
    ideaven_tinydb_store: ICON_STORAGE,
    ideaven_tinydb_delete: ICON_STORAGE,
    ideaven_tinydb_clear: ICON_STORAGE,
    ideaven_file_read: ICON_STORAGE,
    ideaven_file_download: ICON_STORAGE,
    ideaven_clouddb_store: ICON_STORAGE,
    ideaven_clouddb_get: ICON_STORAGE,
    ideaven_clouddb_delete: ICON_STORAGE,
    ideaven_clouddb_has: ICON_STORAGE,
    ideaven_clouddb_subscribe: ICON_STORAGE,
    ideaven_clouddb_unsubscribe: ICON_STORAGE,
    ideaven_webdb_read: ICON_STORAGE,
    ideaven_webdb_write: ICON_STORAGE,
    // Connectivity
    ideaven_web_get: ICON_CONNECTIVITY,
    ideaven_web_post: ICON_CONNECTIVITY,
    ideaven_bt_request: ICON_CONNECTIVITY,
    ideaven_bt_connect: ICON_CONNECTIVITY,
    ideaven_bt_disconnect: ICON_CONNECTIVITY,
    ideaven_bt_read: ICON_CONNECTIVITY,
    ideaven_bt_write: ICON_CONNECTIVITY,
    ideaven_bt_subscribe: ICON_CONNECTIVITY,
    ideaven_bt_unsubscribe: ICON_CONNECTIVITY,
    ideaven_bt_server_start: ICON_CONNECTIVITY,
    // Media
    ideaven_player_command: ICON_MEDIA,
    ideaven_player_volume: ICON_MEDIA,
  };

  for (const [type, iconSrc] of Object.entries(BLOCK_CATEGORY_ICON)) {
    const def = defs[type];
    if (def && def.init) {
      const originalInit = def.init;
      def.init = function (this: any) {
        this.appendDummyInput().appendField(new Blockly.FieldImage(iconSrc, 16, 16, ""));
        originalInit.call(this);
      };
    }
  }
}

/**
 * Build the toolbox for a project type. Every category listed here contains at
 * least one real block (built-in or IDEAVEN custom) — no empty categories. The
 * per-type sets grow as new runtimes land; unsupported operations stay absent
 * rather than shown empty (no fake blocks).
 */
export function buildToolbox(Blockly: BlocklyModule, projectType?: string, locale?: string): any {
  void Blockly;
  const loc: Locale = locale === "id" ? "id" : "en";
  const block = (type: string) => ({ kind: "block", type });
  const cat = (name: string, colour: string, contents: any[], icon?: string) =>
    ({ kind: "category", name, colour, contents, ...(icon ? { icon } : {}) });

  const logic = cat(t(loc, "Logic", "Logika"), "#1f47c6", [
    block("controls_if"), block("logic_compare"), block("logic_operation"),
    block("logic_boolean"), block("logic_negate"),
  ], ICON_LOGIC);
  const loops = cat(t(loc, "Loops", "Perulangan"), "#2f5be0", [
    block("controls_repeat_ext"), block("controls_whileUntil"), block("controls_for"),
    block("controls_forEach"), block("controls_flow_statements"),
  ], ICON_LOOPS);
  const math = cat(t(loc, "Math", "Matematika"), "#4e74de", [
    block("math_number"), block("math_arithmetic"), block("math_modulo"),
    block("math_single"), block("math_round"), block("math_constrain"),
    block("math_random_int"),
  ], ICON_MATH);
  const text = cat(t(loc, "Text", "Teks"), "#6a90ee", [
    block("text"), block("text_join"), block("text_append"), block("text_length"),
    block("text_isEmpty"),
  ], ICON_TEXT);
  const lists = cat(t(loc, "Lists", "Daftar"), "#1737a8", [
    block("lists_create_with"), block("lists_repeat"), block("lists_length"),
    block("lists_isEmpty"), block("lists_indexOf"), block("lists_getIndex"),
  ], ICON_LISTS);
  const variables = { kind: "category", name: t(loc, "Variables", "Variabel"), custom: "VARIABLE", colour: "#3b74d9", icon: ICON_VARIABLES };
  const functions = { kind: "category", name: t(loc, "Functions", "Fungsi"), custom: "PROCEDURE", colour: "#7c9cf0", icon: ICON_FUNCTIONS };
  const events = cat(t(loc, "Events", "Peristiwa"), "#2649b8", [
    block("ideaven_on_start"), block("ideaven_on_click"), block("ideaven_on_key"), block("ideaven_on_event"),
  ], ICON_EVENTS);
  const ui = cat(t(loc, "UI", "Antarmuka"), "#4e74de", [block("ideaven_set_text")], ICON_UI);
  const navigation = cat(t(loc, "Navigation", "Navigasi"), "#2f5be0", [block("ideaven_navigate")], ICON_NAV);
  const data = cat(t(loc, "Data", "Data"), "#3b74d9", [block("ideaven_set_var"), block("ideaven_get_var")], ICON_DATA);
  const gameLogic = cat(t(loc, "Game Logic", "Logika Permainan"), "#1737a8", [
    block("ideaven_change_score"), block("ideaven_set_score"), block("ideaven_get_score"),
    block("ideaven_set_var"), block("ideaven_get_var"),
  ], ICON_GAME_LOGIC);
  const gameObjects = cat(t(loc, "Game Objects", "Objek Permainan"), "#4e74de", [
    block("ideaven_move"), block("ideaven_set_position"), block("ideaven_set_rotation"),
    block("ideaven_set_size"), block("ideaven_set_color"), block("ideaven_set_visible"),
  ], ICON_GAME_OBJECTS);
  const objects3d = cat(t(loc, "3D Objects", "Objek 3D"), "#2f5be0", [
    block("ideaven_set_position3"), block("ideaven_set_rotation3"), block("ideaven_set_scale3"),
    block("ideaven_move3"), block("ideaven_set_color3"), block("ideaven_set_visible3"),
  ], ICON_3D_OBJECTS);
  const camera3d = cat(t(loc, "Camera", "Kamera"), "#1f47c6", [
    block("ideaven_set_camera_position"), block("ideaven_set_camera_fov"),
  ], ICON_CAMERA);
  const lighting3d = cat(t(loc, "Lighting", "Pencahayaan"), "#4e74de", [
    block("ideaven_set_light_intensity"), block("ideaven_set_light_color"),
    block("ideaven_set_light_enabled"),
  ], ICON_LIGHTING);
  const physics3d = cat(t(loc, "Physics", "Fisika"), "#1737a8", [
    block("ideaven_set_gravity3"), block("ideaven_apply_force3"),
    block("ideaven_apply_impulse3"), block("ideaven_set_velocity3"),
    block("ideaven_set_mass3"), block("ideaven_set_friction3"),
    block("ideaven_set_restitution3"),
  ], ICON_PHYSICS);
  const storage = cat(t(loc, "Storage", "Penyimpanan"), "#6a90ee", [
    block("ideaven_tinydb_store"), block("ideaven_tinydb_delete"),
    block("ideaven_tinydb_clear"), block("ideaven_file_read"), block("ideaven_file_download"),
    block("ideaven_clouddb_store"), block("ideaven_clouddb_get"),
    block("ideaven_clouddb_delete"), block("ideaven_clouddb_has"),
    block("ideaven_clouddb_subscribe"), block("ideaven_clouddb_unsubscribe"),
    block("ideaven_webdb_read"), block("ideaven_webdb_write"),
  ], ICON_STORAGE);
  const connectivity = cat(t(loc, "Connectivity", "Konektivitas"), "#1f47c6", [
    block("ideaven_web_get"), block("ideaven_web_post"),
    block("ideaven_bt_request"), block("ideaven_bt_connect"), block("ideaven_bt_disconnect"),
    block("ideaven_bt_read"), block("ideaven_bt_write"),
    block("ideaven_bt_subscribe"), block("ideaven_bt_unsubscribe"),
    block("ideaven_bt_server_start"),
  ], ICON_CONNECTIVITY);
  const media = cat(t(loc, "Media", "Media"), "#4e74de", [
    block("ideaven_player_command"), block("ideaven_player_volume"),
  ], ICON_MEDIA);

  let contents: any[];
  if (projectType === "game") {
    // 2D runtime-backed categories only. Physics/Collision/Animation blocks
    // stay absent until the shared 2D runtime exposes those operations to the
    // sandbox (no parallel engine, no fake blocks). Media (audio) is real.
    contents = [logic, loops, math, variables, events, gameObjects, gameLogic, media];
  } else if (projectType === "3d") {
    // 3D blocks drive the REAL Viewport3D runtime via the bridge (transforms,
    // visibility, material color, camera, lights, and rigid-body physics).
    contents = [logic, loops, math, variables, events, objects3d, physics3d, camera3d, lighting3d, media];
  } else {
    // Web application (default / "app").
    contents = [logic, loops, math, text, lists, variables, functions, events, ui, navigation, data, storage, connectivity, media];
  }

  return { kind: "categoryToolbox", contents };
}

/** IDEAVEN theme built from the shared design tokens. `dark` selects the
 *  dark (navy) variant; any other value produces the light variant.
 *  Block colours and markers stay the same in both variants so blocks are
 *  always distinguishable from their background. */
export function ideavenTheme(Blockly: BlocklyModule, dark = true): any {
  const isDark = dark === true;
  // Landing identity: warm white canvas, charcoal text, cobalt accents.
  const bg = isDark ? "#141821" : "#faf7f2";
  const panel = isDark ? "#1b202b" : "#f4f0e9";
  const fg = isDark ? "#f4f6fc" : "#1c1f26";
  const flyoutBg = isDark ? "#171c26" : "#fffdf9";
  const scrollbar = isDark ? "#2c3444" : "#c9c3b8";

  return Blockly.Theme.defineTheme("ideaven", {
    name: "ideaven",
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: bg,
      toolboxBackgroundColour: panel,
      toolboxForegroundColour: fg,
      flyoutBackgroundColour: flyoutBg,
      flyoutForegroundColour: fg,
      flyoutOpacity: 0.95,
      scrollbarColour: scrollbar,
      insertionMarkerColour: "#1f47c6",
      insertionMarkerOpacity: 0.4,
      markerColour: "#2f5be0",
      cursorColour: "#1f47c6",
    },
    blockStyles: {
      logic_blocks: { colourPrimary: "#1f47c6" },
      loop_blocks: { colourPrimary: "#2f5be0" },
      math_blocks: { colourPrimary: "#4e74de" },
      text_blocks: { colourPrimary: "#6a90ee" },
      list_blocks: { colourPrimary: "#1737a8" },
      variable_blocks: { colourPrimary: "#3b74d9" },
      procedure_blocks: { colourPrimary: "#7c9cf0" },
    },
    categoryStyles: {
      logic_category: { colour: "#1f47c6" },
      loop_category: { colour: "#2f5be0" },
      math_category: { colour: "#4e74de" },
      text_category: { colour: "#6a90ee" },
      list_category: { colour: "#1737a8" },
      variable_category: { colour: "#3b74d9" },
      procedure_category: { colour: "#7c9cf0" },
    },
  });
}