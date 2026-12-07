/* Data layer: reads students & vocabulary from a Google Sheet stored in Google Drive.
   The sheet must be shared as "Anyone with the link can view".
   We read each tab as CSV through the Google Visualization endpoint (CORS-enabled, no API key). */
(function () {
  "use strict";

  const SAMPLE_STUDENTS = [
    "ด.ช. กิตติพัฒน์", "ด.ญ. กัญญาณัฐ", "ด.ช. ณัฐวุฒิ", "ด.ญ. ณิชาภัทร", "ด.ช. ธนกร", "ด.ญ. ธัญชนก",
    "ด.ช. ปภาวิน", "ด.ญ. ปริยากร", "ด.ช. พีรพัฒน์", "ด.ญ. พิมพ์ชนก", "ด.ช. ภูริณัฐ", "ด.ญ. ภัทรนันท์",
    "ด.ช. รัชชานนท์", "ด.ญ. รินรดา", "ด.ช. วรเมธ", "ด.ญ. วรินทร์ลดา", "ด.ช. ศุภกร", "ด.ญ. ศิรประภา",
    "ด.ช. สิรวิชญ์", "ด.ญ. สุพิชชา", "ด.ช. อชิระ", "ด.ญ. อัญชิษฐา", "ด.ช. ธีรภัทร", "ด.ญ. เขมิกา",
    "ด.ช. ชยพล", "ด.ญ. ชนัญชิดา", "ด.ช. ปุณณวิช"
  ].map((name) => ({ name, cls: "ป.4/1" }));

  const SAMPLE_WORDS = [
    ["Christmas", "วันคริสต์มาส"], ["Santa Claus", "ซานตาคลอส"], ["reindeer", "กวางเรนเดียร์"],
    ["snowman", "ตุ๊กตาหิมะ"], ["gift", "ของขวัญ"], ["star", "ดาว"], ["bell", "กระดิ่ง / ระฆัง"],
    ["tree", "ต้นไม้"], ["candy cane", "ลูกกวาดรูปไม้เท้า"], ["snow", "หิมะ"], ["sleigh", "เลื่อนหิมะ"],
    ["stocking", "ถุงเท้ายาว"], ["candle", "เทียน"], ["cookie", "คุกกี้"], ["angel", "นางฟ้า"],
    ["winter", "ฤดูหนาว"], ["family", "ครอบครัว"], ["happy", "มีความสุข"], ["cold", "หนาว"],
    ["red", "สีแดง"], ["green", "สีเขียว"], ["elf", "เอลฟ์ / ผู้ช่วยซานต้า"], ["chimney", "ปล่องไฟ"],
    ["present", "ของขวัญ"], ["holiday", "วันหยุด"]
  ].map(([word, meaning]) => ({ word, meaning, cat: "คริสต์มาส" }));

  /* RFC-4180-ish CSV parser (handles quotes, commas and newlines inside quotes) */
  function parseCSV(text) {
    const rows = [];
    let row = [], field = "", i = 0, q = false;
    text = text.replace(/^﻿/, "");
    while (i < text.length) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else q = false;
        } else field += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += c;
      i++;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v !== ""));
  }

  /* find column index whose header matches any alias */
  function findCol(header, aliases) {
    const norm = header.map((h) => h.toLowerCase().replace(/\s+/g, ""));
    for (const a of aliases) {
      const idx = norm.findIndex((h) => h === a || h.includes(a));
      if (idx !== -1) return idx;
    }
    return -1;
  }

  function rowsToStudents(rows) {
    if (!rows.length) return [];
    const header = rows[0];
    let nameI = findCol(header, ["ชื่อ-นามสกุล", "ชื่อ", "name", "student"]);
    const clsI = findCol(header, ["ห้อง", "ชั้น", "class", "room"]);
    const nickI = findCol(header, ["ชื่อเล่น", "nickname"]);
    if (nickI !== -1 && nickI === nameI) nameI = findCol(header.map((h, i) => (i === nickI ? "" : h)), ["ชื่อ", "name"]);
    const hasHeader = nameI !== -1 || clsI !== -1;
    if (nameI === -1) nameI = 0;
    const body = hasHeader ? rows.slice(1) : rows;
    return body
      .map((r) => {
        let name = r[nameI] || "";
        const nick = nickI !== -1 ? r[nickI] : "";
        if (nick && name) name = `${name} (${nick})`;
        else if (nick) name = nick;
        return { name, cls: clsI !== -1 ? r[clsI] || "" : "" };
      })
      .filter((s) => s.name);
  }

  function rowsToWords(rows) {
    if (!rows.length) return [];
    const header = rows[0];
    let wI = findCol(header, ["คำศัพท์", "คำ", "word", "vocab"]);
    const mI = findCol(header, ["ความหมาย", "แปล", "meaning", "translation"]);
    const cI = findCol(header, ["หมวด", "บท", "category", "unit", "topic"]);
    const hasHeader = wI !== -1 || mI !== -1;
    if (wI === -1) wI = 0;
    const meaningIdx = mI !== -1 ? mI : (hasHeader ? -1 : 1);
    const body = hasHeader ? rows.slice(1) : rows;
    return body
      .map((r) => ({ word: r[wI] || "", meaning: meaningIdx !== -1 ? r[meaningIdx] || "" : "", cat: cI !== -1 ? r[cI] || "" : "" }))
      .filter((w) => w.word);
  }

  function extractSheetId(url) {
    const m = String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (m && m[1] !== "e") return m[1];
    if (/^[a-zA-Z0-9-_]{30,}$/.test(String(url).trim())) return String(url).trim();
    return null;
  }

  async function fetchSheet(id, sheetName) {
    const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(sheetName)}`;
    let res;
    try {
      res = await fetch(url, { cache: "no-store" });
    } catch (e) {
      throw new Error("เชื่อมต่อ Google Drive ไม่ได้ — ตรวจสอบอินเทอร์เน็ต และตั้งค่าแชร์เป็น \"ทุกคนที่มีลิงก์\"");
    }
    const text = await res.text();
    if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) {
      throw new Error(`อ่านแผ่นงาน "${sheetName}" ไม่ได้ — ตรวจสอบชื่อแผ่นงาน และตั้งค่าแชร์เป็น "ทุกคนที่มีลิงก์ดูได้"`);
    }
    return parseCSV(text);
  }

  async function loadFromSheet(urlOrId, studentSheet, wordSheet) {
    const id = extractSheetId(urlOrId);
    if (!id) throw new Error("ลิงก์ไม่ถูกต้อง — ต้องเป็นลิงก์ Google ชีต เช่น https://docs.google.com/spreadsheets/d/...");
    const [sRows, wRows] = await Promise.all([fetchSheet(id, studentSheet), fetchSheet(id, wordSheet)]);
    const students = rowsToStudents(sRows);
    const words = rowsToWords(wRows);
    // gviz returns the FIRST tab when the name is wrong; detect the obvious mix-up
    if (studentSheet !== wordSheet && JSON.stringify(sRows) === JSON.stringify(wRows)) {
      throw new Error(`ไม่พบแผ่นงานชื่อ "${studentSheet}" หรือ "${wordSheet}" — ตรวจสอบชื่อแผ่นงานให้ตรงกับในชีต`);
    }
    if (!students.length) throw new Error(`แผ่นงาน "${studentSheet}" ไม่มีรายชื่อนักเรียน`);
    if (!words.length) throw new Error(`แผ่นงาน "${wordSheet}" ไม่มีคำศัพท์`);
    return { students, words };
  }

  window.XmasData = {
    SAMPLE_STUDENTS, SAMPLE_WORDS, parseCSV, rowsToStudents, rowsToWords, extractSheetId, loadFromSheet
  };
})();
