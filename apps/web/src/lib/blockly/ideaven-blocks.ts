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

type Locale = "id" | "en";

/** Localized string helper: Indonesian when the active locale is "id". */
function t(locale: Locale | undefined, en: string, id: string): string {
  return locale === "id" ? id : en;
}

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

  // ===================================================================
  // APP — UI / Navigation / Data (web "app" projects)
  // ===================================================================
  defs["ideaven_set_text"] = {
    init() {
      this.appendDummyInput()
        .appendField(t(loc, "set text of", "atur teks"))
        .appendField(new Blockly.FieldTextInput("appTitle"), "COMPONENT")
        .appendField(t(loc, "to", "ke"))
        .appendField(new Blockly.FieldTextInput("Hello, IDEAVEN!"), "TEXT");
      this.setPreviousStatement(true);
      this.setNextStatement(true);
      this.setColour(MINT);
      this.setTooltip(t(loc, "Changes the text of a component.", "Mengubah teks sebuah komponen."));
    },
  };
  generators["ideaven_set_text"] = (b, g) => {
    const id = g.quote_(b.getFieldValue("COMPONENT"));
    const text = g.quote_(b.getFieldValue("TEXT"));
    return `Ideaven.setText(${id}, ${text});\n`;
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
  const cat = (name: string, colour: string, contents: any[]) => ({ kind: "category", name, colour, contents });

  const logic = cat(t(loc, "Logic", "Logika"), "210", [
    block("controls_if"), block("logic_compare"), block("logic_operation"),
    block("logic_boolean"), block("logic_negate"),
  ]);
  const loops = cat(t(loc, "Loops", "Perulangan"), "120", [
    block("controls_repeat_ext"), block("controls_whileUntil"), block("controls_for"),
    block("controls_forEach"), block("controls_flow_statements"),
  ]);
  const math = cat(t(loc, "Math", "Matematika"), "230", [
    block("math_number"), block("math_arithmetic"), block("math_modulo"),
    block("math_single"), block("math_round"), block("math_constrain"),
    block("math_random_int"),
  ]);
  const text = cat(t(loc, "Text", "Teks"), "160", [
    block("text"), block("text_join"), block("text_append"), block("text_length"),
    block("text_isEmpty"),
  ]);
  const lists = cat(t(loc, "Lists", "Daftar"), "260", [
    block("lists_create_with"), block("lists_repeat"), block("lists_length"),
    block("lists_isEmpty"), block("lists_indexOf"), block("lists_getIndex"),
  ]);
  const variables = { kind: "category", name: t(loc, "Variables", "Variabel"), custom: "VARIABLE", colour: "330" };
  const functions = { kind: "category", name: t(loc, "Functions", "Fungsi"), custom: "PROCEDURE", colour: "290" };
  const events = cat(t(loc, "Events", "Peristiwa"), "270", [
    block("ideaven_on_start"), block("ideaven_on_click"), block("ideaven_on_key"),
  ]);
  const ui = cat(t(loc, "UI", "Antarmuka"), "150", [block("ideaven_set_text")]);
  const navigation = cat(t(loc, "Navigation", "Navigasi"), "200", [block("ideaven_navigate")]);
  const data = cat(t(loc, "Data", "Data"), "330", [block("ideaven_set_var"), block("ideaven_get_var")]);
  const gameLogic = cat(t(loc, "Game Logic", "Logika Permainan"), "40", [
    block("ideaven_change_score"), block("ideaven_set_score"), block("ideaven_get_score"),
    block("ideaven_set_var"), block("ideaven_get_var"),
  ]);
  const gameObjects = cat(t(loc, "Game Objects", "Objek Permainan"), "150", [
    block("ideaven_move"), block("ideaven_set_position"), block("ideaven_set_rotation"),
    block("ideaven_set_size"), block("ideaven_set_color"), block("ideaven_set_visible"),
  ]);
  const objects3d = cat(t(loc, "3D Objects", "Objek 3D"), "200", [
    block("ideaven_set_position3"), block("ideaven_set_rotation3"), block("ideaven_set_scale3"),
    block("ideaven_move3"), block("ideaven_set_color3"), block("ideaven_set_visible3"),
  ]);
  const camera3d = cat(t(loc, "Camera", "Kamera"), "195", [
    block("ideaven_set_camera_position"), block("ideaven_set_camera_fov"),
  ]);
  const lighting3d = cat(t(loc, "Lighting", "Pencahayaan"), "45", [
    block("ideaven_set_light_intensity"), block("ideaven_set_light_color"),
    block("ideaven_set_light_enabled"),
  ]);
  const physics3d = cat(t(loc, "Physics", "Fisika"), "35", [
    block("ideaven_set_gravity3"), block("ideaven_apply_force3"),
    block("ideaven_apply_impulse3"), block("ideaven_set_velocity3"),
    block("ideaven_set_mass3"), block("ideaven_set_friction3"),
    block("ideaven_set_restitution3"),
  ]);
  const storage = cat(t(loc, "Storage", "Penyimpanan"), "160", [
    block("ideaven_tinydb_store"), block("ideaven_tinydb_delete"),
    block("ideaven_tinydb_clear"), block("ideaven_file_read"), block("ideaven_file_download"),
    block("ideaven_clouddb_store"), block("ideaven_clouddb_get"),
    block("ideaven_clouddb_delete"), block("ideaven_clouddb_has"),
    block("ideaven_clouddb_subscribe"), block("ideaven_clouddb_unsubscribe"),
    block("ideaven_webdb_read"), block("ideaven_webdb_write"),
  ]);
  const connectivity = cat(t(loc, "Connectivity", "Konektivitas"), "195", [
    block("ideaven_web_get"), block("ideaven_web_post"),
    block("ideaven_bt_request"), block("ideaven_bt_connect"), block("ideaven_bt_disconnect"),
    block("ideaven_bt_read"), block("ideaven_bt_write"),
    block("ideaven_bt_subscribe"), block("ideaven_bt_unsubscribe"),
    block("ideaven_bt_server_start"),
  ]);
  const media = cat(t(loc, "Media", "Media"), "25", [
    block("ideaven_player_command"), block("ideaven_player_volume"),
  ]);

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
  const bg = isDark ? "#0c1120" : "#eef0f7";
  const panel = isDark ? "#151d2d" : "#f7f8fc";
  const fg = isDark ? "#f4f6fc" : "#171a26";
  const flyoutBg = isDark ? "#101624" : "#ffffff";
  const scrollbar = isDark ? "#29334a" : "#cbd2e0";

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
      insertionMarkerColour: "#8f7bff",
      insertionMarkerOpacity: 0.4,
      markerColour: "#46e3b4",
      cursorColour: "#8f7bff",
    },
    blockStyles: {
      logic_blocks: { colourPrimary: "#f2c94c" },
      loop_blocks: { colourPrimary: "#46e3b4" },
      math_blocks: { colourPrimary: "#58c7f0" },
      text_blocks: { colourPrimary: "#a3e635" },
      list_blocks: { colourPrimary: "#60a5fa" },
      variable_blocks: { colourPrimary: "#ff7d9c" },
      procedure_blocks: { colourPrimary: "#e879f9" },
    },
    categoryStyles: {
      logic_category: { colour: "210" },
      loop_category: { colour: "120" },
      math_category: { colour: "230" },
      text_category: { colour: "160" },
      list_category: { colour: "260" },
      variable_category: { colour: "330" },
      procedure_category: { colour: "290" },
    },
  });
}