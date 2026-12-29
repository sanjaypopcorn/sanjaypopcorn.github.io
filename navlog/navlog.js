(function () {
    "use strict";

    const STORAGE_KEY = "navlogo";
    const FILE_NAME = "flight-record.e6bxnavlog";
    const MINUS = "\u2212";
    const DEFAULT_ROWS = 5;
    const CARRY_KEYS_ALWAYS = ["alt", "oat", "ias", "wd", "ws", "var", "dev", "fph"];
    const GAL_TO_L = 3.785411784;

    // C172S Nav III Figure 5-8 (Cruise Performance, 2550 lb, Recommended Lean Mixture)
    // Rows per temp band: [KTAS, GPH] sorted ascending by KTAS
    const C172S_ALTS = [2000, 4000, 6000, 8000, 10000, 12000];
    const C172S_TEMPS = [-20, 0, 20];
    const C172S_POH_FF = {
        2000: {
            "-20": [[92, 6.9], [99, 7.7], [105, 8.6], [111, 9.6], [115, 10.6], [117, 11.1]],
            "0":   [[90, 6.6], [97, 7.3], [104, 8.1], [110, 9.0], [115, 9.9],  [118, 10.5]],
            "20":  [[89, 6.3], [95, 6.9], [102, 7.7], [109, 8.5], [115, 9.4],  [117, 9.9]]
        },
        4000: {
            "-20": [[91, 6.6], [98, 7.4], [104, 8.2], [110, 9.1], [115, 10.1], [118, 10.6], [120, 11.1]],
            "0":   [[89, 6.4], [96, 7.0], [102, 7.7], [109, 8.5], [115, 9.5],  [117, 9.9],  [120, 10.4]],
            "20":  [[87, 6.1], [94, 6.7], [101, 7.3], [107, 8.1], [114, 8.9],  [117, 9.4],  [119, 9.8]]
        },
        6000: {
            "-20": [[96, 7.1], [103, 7.8], [109, 8.6], [115, 9.6], [120, 10.6], [122, 11.1]],
            "0":   [[94, 6.7], [101, 7.4], [108, 8.2], [114, 9.0], [119, 9.9],  [122, 10.4]],
            "20":  [[92, 6.4], [99, 7.0],  [106, 7.7], [112, 8.5], [118, 9.4],  [121, 9.8]]
        },
        8000: {
            "-20": [[94, 6.8], [101, 7.5], [108, 8.2], [114, 9.1], [120, 10.0], [122, 10.5], [125, 11.1]],
            "0":   [[92, 6.5], [99, 7.1],  [106, 7.8], [112, 8.6], [119, 9.4],  [122, 9.9],  [124, 10.4]],
            "20":  [[90, 6.2], [97, 6.8],  [104, 7.4], [111, 8.1], [117, 8.9],  [120, 9.3],  [123, 9.7]]
        },
        10000: {
            "-20": [[100, 7.2], [106, 7.9], [113, 8.7], [119, 9.5], [122, 10.0], [124, 10.5]],
            "0":   [[97, 6.8],  [104, 7.5], [111, 8.2], [117, 9.0], [120, 9.4],  [123, 9.8]],
            "20":  [[95, 6.5],  [102, 7.1], [109, 7.8], [115, 8.5], [119, 8.9],  [122, 9.3]]
        },
        12000: {
            "-20": [[98, 6.9], [105, 7.5], [111, 8.3], [118, 9.1], [121, 9.5]],
            "0":   [[95, 6.6], [102, 7.1], [109, 7.8], [116, 8.5], [119, 8.9]],
            "20":  [[92, 6.3], [100, 6.8], [107, 7.4], [114, 8.1], [117, 8.5]]
        }
    };

    // DOM elements
    const iasToggle = document.getElementById("ias-toggle");
    const iasNote = document.getElementById("ias-note");
    const pohToggle = document.getElementById("poh-toggle");
    const interpWrap = document.getElementById("interp-wrap");
    const ffInterpToggle = document.getElementById("ff-interp-toggle");
    const interpNote = document.getElementById("interp-note");
    const unitGalBtn = document.getElementById("unit-gal");
    const unitLBtn = document.getElementById("unit-l");
    const btnReverse = document.getElementById("btn-reverse");
    const btnSave = document.getElementById("btn-save");
    const btnLoad = document.getElementById("btn-load");
    const btnPrint = document.getElementById("btn-print");
    const btnReset = document.getElementById("btn-reset");
    const fileInput = document.getElementById("file-input");
    const statusEl = document.getElementById("navlog-status");
    const scrollWrap = document.getElementById("navlog-scroll");
    const theadEl = document.getElementById("navlog-thead");
    const tbodyEl = document.getElementById("navlog-tbody");
    const btnAddLine = document.getElementById("btn-add-line");
    const rowMenu = document.getElementById("row-menu");
    const planEl = document.getElementById("navlog-plan");
    const paperEl = document.getElementById("navlog-paper");

    const kpiDist = document.getElementById("kpi-dist");
    const kpiDistNote = document.getElementById("kpi-dist-note");
    const kpiTime = document.getElementById("kpi-time");
    const kpiTimeNote = document.getElementById("kpi-time-note");
    const kpiFused = document.getElementById("kpi-fused");
    const kpiFusedNote = document.getElementById("kpi-fused-note");
    const kpiFrem = document.getElementById("kpi-frem");
    const kpiFremNote = document.getElementById("kpi-frem-note");

    let menuRowIndex = -1;
    let statusTimer = null;

    // Blank row factory matching E6BX schema
    function makeEmptyRow() {
        return {
            cpn: "",
            c: "",
            alt: "",
            oat: "",
            ias: "",
            tas: "",
            wd: "",
            ws: "",
            var: "",
            dev: "",
            dist: "",
            fph: "",
            tasTyped: "",
            wca: null,
            h: null,
            mh: null,
            ch: null,
            gs: null,
            time: null,
            fused: null,
            frem: null,
            error: false
        };
    }

    function makeDefaultState() {
        return {
            version: 1,
            tank: "",
            iasenable: false,
            pohAutoFf: false,
            interpolateFf: true,
            fuelUnit: "gal",
            from: "",
            carried: Array.from({ length: DEFAULT_ROWS }, () => []),
            list: Array.from({ length: DEFAULT_ROWS }, () => makeEmptyRow())
        };
    }

    // Format fuel input nicely (at most 1 decimal, strip trailing .0)
    function fmtFuelInput(v) {
        const n = toNum(v);
        if (n === null) return "";
        const rounded = Math.round(n * 10) / 10;
        if (Object.is(rounded, -0)) return "0";
        return String(rounded);
    }

    function fuelUnitLabel() {
        return state.fuelUnit === "L" ? "L" : "gal";
    }

    function fuelRateLabel() {
        return state.fuelUnit === "L" ? "L/hr" : "gal/hr";
    }

    // C172S Nav III Figure 5-8 lookup: (Alt ft, OAT °C, KTAS) -> { gph, extrapolated }
    function bracketAxis(arr, val) {
        if (val <= arr[0]) return [arr[0], arr[0], val < arr[0]];
        if (val >= arr[arr.length - 1]) return [arr[arr.length - 1], arr[arr.length - 1], val > arr[arr.length - 1]];
        for (let i = 0; i < arr.length - 1; i++) {
            if (val === arr[i]) return [arr[i], arr[i], false];
            if (val < arr[i + 1]) return [arr[i], arr[i + 1], false];
        }
        return [arr[arr.length - 1], arr[arr.length - 1], false];
    }

    function gphAtBlockInterpolated(rows, tas) {
        if (tas < rows[0][0]) return { gph: rows[0][1], extrapolated: true };
        if (tas > rows[rows.length - 1][0]) return { gph: rows[rows.length - 1][1], extrapolated: true };
        for (let i = 0; i < rows.length - 1; i++) {
            const [k0, g0] = rows[i];
            const [k1, g1] = rows[i + 1];
            if (tas === k0) return { gph: g0, extrapolated: false };
            if (tas <= k1) {
                const t = k1 === k0 ? 0 : (tas - k0) / (k1 - k0);
                return { gph: g0 + t * (g1 - g0), extrapolated: false };
            }
        }
        return { gph: rows[rows.length - 1][1], extrapolated: false };
    }

    function gphAtBlockConservative(rows, tas) {
        if (tas < rows[0][0]) return { gph: rows[0][1], extrapolated: true };
        for (let i = 0; i < rows.length; i++) {
            if (rows[i][0] >= tas) return { gph: rows[i][1], extrapolated: false };
        }
        return { gph: rows[rows.length - 1][1], extrapolated: true };
    }

    function lookupC172SFlow(altFt, oatC, tas, interpolate) {
        if (altFt === null || oatC === null || tas === null || tas <= 0) return null;
        const isaTemp = 15 - 1.98 * (altFt / 1000);
        const isaDev = oatC - isaTemp;

        const [a0, a1, altEx] = bracketAxis(C172S_ALTS, altFt);
        const [t0, t1, tmpEx] = bracketAxis(C172S_TEMPS, isaDev);
        let extrapolated = altEx || tmpEx;

        if (!interpolate) {
            // Conservative bracket: highest GPH across bracketing (alt, temp) cells,
            // taking the lowest row with KTAS >= target in each cell.
            const alts = a0 === a1 ? [a0] : [a0, a1];
            const temps = t0 === t1 ? [t0] : [t0, t1];
            let maxGph = -Infinity;
            for (const a of alts) {
                for (const tp of temps) {
                    const res = gphAtBlockConservative(C172S_POH_FF[a][String(tp)], tas);
                    if (res.extrapolated) extrapolated = true;
                    if (res.gph > maxGph) maxGph = res.gph;
                }
            }
            return { gph: maxGph, extrapolated };
        }

        // Trilinear interpolation: Alt x ISA Dev x KTAS
        const interpAtAlt = (alt) => {
            const b0 = gphAtBlockInterpolated(C172S_POH_FF[alt][String(t0)], tas);
            if (b0.extrapolated) extrapolated = true;
            if (t0 === t1) return b0.gph;
            const b1 = gphAtBlockInterpolated(C172S_POH_FF[alt][String(t1)], tas);
            if (b1.extrapolated) extrapolated = true;
            const tt = (isaDev - t0) / (t1 - t0);
            return b0.gph + tt * (b1.gph - b0.gph);
        };

        const g0 = interpAtAlt(a0);
        if (a0 === a1) return { gph: g0, extrapolated };
        const g1 = interpAtAlt(a1);
        const ta = (altFt - a0) / (a1 - a0);
        return { gph: g0 + ta * (g1 - g0), extrapolated };
    }

    // Parse helpers
    function toNum(v) {
        if (v === "" || v === null || v === undefined) return null;
        if (typeof v === "number") return Number.isFinite(v) ? v : null;
        const cleaned = String(v).trim().replace(/\u2212/g, "-");
        if (cleaned === "" || cleaned === "-" || cleaned === "+" || cleaned === "." || cleaned === "-.") {
            return null;
        }
        const n = Number(cleaned);
        return Number.isFinite(n) ? n : null;
    }

    function sanitizeNumberField(v) {
        const n = toNum(v);
        return n === null ? "" : n;
    }

    function fmtNum(n) {
        if (n === null || n === undefined || n === "" || !Number.isFinite(Number(n))) return "";
        const val = Number(n);
        if (Object.is(val, -0)) return "0";
        const s = String(val);
        return s.startsWith("-") ? MINUS + s.slice(1) : s;
    }

    function fmtFixed(n, digits) {
        if (n === null || n === undefined || !Number.isFinite(n)) return "";
        const rounded = Number(n.toFixed(digits));
        const val = Object.is(rounded, -0) ? 0 : rounded;
        const s = val.toFixed(digits);
        return s.startsWith("-") ? MINUS + s.slice(1) : s;
    }

    function fmtDistSum(n) {
        if (!Number.isFinite(n)) return "";
        return String(Number(n.toFixed(2))).replace("-", MINUS);
    }

    function pad3(deg) {
        if (deg === null || deg === undefined || !Number.isFinite(deg)) return "";
        return String(Math.round(deg)).padStart(3, "0");
    }

    function wrap360(deg) {
        const n = ((Math.round(deg) % 360) + 360) % 360;
        return n === 0 ? 360 : n;
    }

    function fmtSignedInt(n) {
        if (n === null || n === undefined || !Number.isFinite(n)) return "";
        const r = Math.round(n);
        if (r > 0) return "+" + r;
        if (r < 0) return MINUS + Math.abs(r);
        return "0";
    }

    function fmtHMM(totalMinutes) {
        if (totalMinutes === null || totalMinutes === undefined || !Number.isFinite(totalMinutes)) return "";
        const mins = Math.max(0, Math.round(totalMinutes));
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return h + ":" + String(m).padStart(2, "0");
    }

    function escapeHtml(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    // Standard ISA TAS calculation from CAS, pressure altitude (ft), OAT (°C)
    function tasFromCas(cas, altFt, oatC) {
        if (cas === null || altFt === null || oatC === null) return null;
        if (cas < 0 || oatC <= -273.15) return null;
        const base = 1 - 6.8755856e-6 * altFt;
        if (base <= 0) return null;
        const delta = Math.pow(base, 5.2558797);
        const sigma = delta * (288.15 / (oatC + 273.15));
        if (sigma <= 0) return null;
        return Math.round(cas / Math.sqrt(sigma));
    }

    // UTF-8 safe Base64 helpers for .e6bxnavlog
    function encodeBase64Utf8(str) {
        const bytes = new TextEncoder().encode(str);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }

    function decodeBase64Utf8(b64) {
        const binary = atob(b64.trim());
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        return new TextDecoder().decode(bytes);
    }

    function normalizeState(raw) {
        if (!raw || typeof raw !== "object" || !Array.isArray(raw.list)) {
            return makeDefaultState();
        }
        const list = raw.list.length > 0
            ? raw.list.map((r) => {
                const row = makeEmptyRow();
                if (!r || typeof r !== "object") return row;
                row.cpn = typeof r.cpn === "string" ? r.cpn.slice(0, 10) : "";
                ["c", "alt", "oat", "ias", "tas", "wd", "ws", "var", "dev", "dist", "fph"].forEach((k) => {
                    row[k] = sanitizeNumberField(r[k]);
                });
                row.tasTyped = r.tasTyped === undefined || r.tasTyped === ""
                    ? (raw.iasenable ? "" : row.tas)
                    : sanitizeNumberField(r.tasTyped);
                return row;
            })
            : [makeEmptyRow()];

        return {
            version: 1,
            tank: sanitizeNumberField(raw.tank),
            iasenable: Boolean(raw.iasenable),
            pohAutoFf: Boolean(raw.pohAutoFf),
            interpolateFf: raw.interpolateFf === undefined ? true : Boolean(raw.interpolateFf),
            fuelUnit: raw.fuelUnit === "L" ? "L" : "gal",
            from: typeof raw.from === "string" ? raw.from.slice(0, 10) : "",
            carried: Array.from({ length: list.length }, () => []),
            list
        };
    }

    function loadFromStorage() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return makeDefaultState();
            return normalizeState(JSON.parse(raw));
        } catch (_err) {
            return makeDefaultState();
        }
    }

    function saveToStorage() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (_err) {
            // Ignore quota/storage errors
        }
    }

    function showStatus(msg, isError) {
        if (statusTimer) clearTimeout(statusTimer);
        statusEl.textContent = msg;
        statusEl.classList.toggle("navlog__status--error", Boolean(isError));
        statusEl.hidden = false;
        statusTimer = setTimeout(() => {
            statusEl.hidden = true;
        }, 3500);
    }

    // Main state
    let state = loadFromStorage();
    let computed = {
        effective: [],
        totals: {
            dist: 0,
            hasDist: false,
            time: 0,
            hasTime: false,
            fused: 0,
            hasFused: false,
            frem: null,
            hasFrem: false,
            anyError: false,
            validLegs: 0,
            attemptedLegs: 0,
            lastFph: null
        },
        routeLegs: [],
        autoFf: []
    };

    function rowHasFlightInput(row) {
        return row.cpn !== "" || row.c !== "" || row.dist !== "";
    }

    // Core calculation engine — exact E6BX rounding order, carry-down, and optional C172S POH FF
    function recompute() {
        const autoFfMode = state.pohAutoFf;
        const baseCarry = state.iasenable
            ? CARRY_KEYS_ALWAYS
            : [...CARRY_KEYS_ALWAYS, "tas"];
        const carryKeys = autoFfMode
            ? baseCarry.filter((k) => k !== "fph")
            : baseCarry;

        const lastSeen = {};
        const effective = [];
        const carriedAll = [];
        const routeLegs = [];
        const autoFf = [];

        const tankVal = toNum(state.tank);
        let runningFuel = tankVal;

        let totalDist = 0;
        let hasDist = false;
        let totalTime = 0;
        let hasTime = false;
        let totalFused = 0;
        let hasFused = false;
        let anyError = false;
        let validLegs = 0;
        let attemptedLegs = 0;
        let lastFph = null;
        let cumMinutes = 0;

        for (let i = 0; i < state.list.length; i++) {
            const row = state.list[i];
            const eff = {};
            const carriedKeys = [];

            // Copy non-cascading fields directly
            eff.cpn = row.cpn;
            eff.c = toNum(row.c);
            eff.dist = toNum(row.dist);

            // Handle cascading fields
            for (let k = 0; k < carryKeys.length; k++) {
                const key = carryKeys[k];
                const rawVal = toNum(row[key]);
                if (rawVal !== null) {
                    lastSeen[key] = rawVal;
                    eff[key] = rawVal;
                } else if (lastSeen[key] !== undefined) {
                    eff[key] = lastSeen[key];
                    carriedKeys.push(key);
                } else {
                    eff[key] = null;
                }
            }

            // Compute TAS when CAS mode is enabled
            if (state.iasenable) {
                const calcTas = tasFromCas(eff.ias, eff.alt, eff.oat);
                row.tas = calcTas !== null ? calcTas : "";
                eff.tas = calcTas;
            } else {
                // In direct TAS mode, ensure row.tas stays synchronized with what user typed
                if (eff.tas === null) {
                    row.tas = row.tasTyped === "" ? "" : sanitizeNumberField(row.tasTyped);
                }
            }

            // Fuel per hour: in Auto FF (C172S) mode, manual entry overrides; blank uses POH lookup
            let ffInfo = null;
            if (autoFfMode) {
                const manualFph = toNum(row.fph);
                if (manualFph !== null) {
                    eff.fph = manualFph;
                } else {
                    const lookup = lookupC172SFlow(eff.alt, eff.oat, eff.tas, state.interpolateFf);
                    if (lookup) {
                        const rate = state.fuelUnit === "L" ? lookup.gph * GAL_TO_L : lookup.gph;
                        eff.fph = rate;
                        ffInfo = { isAuto: true, value: rate, extrapolated: lookup.extrapolated };
                    } else {
                        eff.fph = null;
                    }
                }
            }
            autoFf.push(ffInfo);

            // Reset calculated outputs
            row.wca = null;
            row.h = null;
            row.mh = null;
            row.ch = null;
            row.gs = null;
            row.time = null;
            row.fused = null;
            row.frem = null;
            row.error = false;

            const tc = eff.c;
            const tas = eff.tas;
            const wd = eff.wd;
            const ws = eff.ws;
            const magVar = eff.var;
            const magDev = eff.dev;
            const dist = eff.dist;
            const fph = eff.fph;

            // Determine whether wind triangle can be solved
            const canSolveWind = tc !== null && tas !== null && tas > 0 && (ws === null || ws === 0 || wd !== null);
            const hasLegIntent = tc !== null && dist !== null;

            if (canSolveWind) {
                let wca = null;
                let gs = null;

                if (ws === null || ws === 0) {
                    wca = 0;
                    gs = Math.round(tas);
                } else {
                    const rel = ((wd - tc) * Math.PI) / 180;
                    const sinWca = (ws / tas) * Math.sin(rel);
                    if (Math.abs(sinWca) > 1) {
                        row.error = true;
                    } else {
                        const wcaRad = Math.asin(sinWca);
                        wca = Math.round((wcaRad * 180) / Math.PI);
                        if (Object.is(wca, -0)) wca = 0;
                        gs = Math.round(tas * Math.cos(wcaRad) - ws * Math.cos(rel));
                        if (!Number.isFinite(gs) || gs <= 0) {
                            row.error = true;
                        }
                    }
                }

                if (row.error) {
                    if (hasLegIntent || rowHasFlightInput(row)) {
                        anyError = true;
                        attemptedLegs++;
                    }
                } else {
                    row.wca = wca;
                    row.gs = gs;
                    row.h = wrap360(tc + wca);
                    if (magVar !== null) {
                        row.mh = wrap360(row.h + magVar);
                        if (magDev !== null) {
                            row.ch = wrap360(row.mh + magDev);
                        }
                    }

                    if (dist !== null && gs > 0) {
                        totalDist += dist;
                        hasDist = true;
                        // Feed rounded integer GS into unrounded time (minutes)
                        const legTime = (dist / gs) * 60;
                        row.time = legTime;
                        totalTime += legTime;
                        hasTime = true;
                        cumMinutes += legTime;

                        validLegs++;
                        attemptedLegs++;

                        if (fph !== null) {
                            const legFuel = (legTime / 60) * fph;
                            row.fused = legFuel;
                            totalFused += legFuel;
                            hasFused = true;
                            lastFph = fph;

                            if (runningFuel !== null) {
                                runningFuel = runningFuel - legFuel;
                                row.frem = runningFuel;
                            }
                        }

                        routeLegs.push({
                            index: i,
                            cpn: row.cpn || ("PT " + (i + 1)),
                            tc,
                            dist,
                            wd: ws && ws > 0 ? wd : null,
                            ws: ws && ws > 0 ? ws : null,
                            ch: row.ch,
                            mh: row.mh,
                            h: row.h,
                            time: legTime,
                            cumTime: cumMinutes
                        });
                    }
                }
            } else if (hasLegIntent && tas !== null && tas <= 0) {
                row.error = true;
                anyError = true;
                attemptedLegs++;
            }

            effective.push(eff);
            carriedAll.push(carriedKeys);
        }

        state.carried = carriedAll;
        computed = {
            effective,
            totals: {
                dist: totalDist,
                hasDist,
                time: totalTime,
                hasTime,
                fused: totalFused,
                hasFused,
                frem: runningFuel,
                hasFrem: tankVal !== null && hasFused && !anyError,
                anyError,
                validLegs,
                attemptedLegs,
                lastFph
            },
            routeLegs,
            autoFf
        };

        saveToStorage();
    }

    // Build table header (2 tiers, matching E6BX exactly)
    function renderHeader() {
        const cas = state.iasenable;
        const speedCols = cas ? 3 : 1;

        theadEl.innerHTML = `
            <tr class="navlog__groups">
                <th class="navlog__name" colspan="1">Check point</th>
                <th class="navlog__grp-sep" colspan="2">Leg</th>
                <th class="navlog__grp-sep" colspan="${speedCols}">Speed</th>
                <th class="navlog__grp-sep" colspan="3">Wind</th>
                <th class="navlog__grp-sep" colspan="5">Heading</th>
                <th class="navlog__grp-sep" colspan="3">Distance and time</th>
                <th class="navlog__grp-sep" colspan="3">Fuel</th>
                <th colspan="1"></th>
            </tr>
            <tr class="navlog__heads">
                <th class="navlog__name">To</th>
                <th class="navlog__grp-sep">True<br>course<small>°</small></th>
                <th>Alt.<small>ft</small></th>
                ${cas ? `
                <th class="navlog__grp-sep">Outs.<br>air temp.<small>°C</small></th>
                <th>Cal.<br>air spd<small>kt</small></th>
                <th>True<br>air spd<small>kt</small></th>
                ` : `
                <th class="navlog__grp-sep">True<br>air spd<small>kt</small></th>
                `}
                <th class="navlog__grp-sep">True<br>wind dir<small>°</small></th>
                <th>Wind<br>spd<small>kt</small></th>
                <th>Wind<br>corr. ang.<small>°</small></th>
                <th class="navlog__grp-sep">True<br>hdg<small>°</small></th>
                <th>Mag<br>var<small>W+ E−</small></th>
                <th>Mag<br>hdg<small>°</small></th>
                <th>Mag<br>dev<small>°</small></th>
                <th>Comps<br>hdg<small>°</small></th>
                <th class="navlog__grp-sep">Dist<small>NM</small></th>
                <th>Grnd<br>spd<small>kt</small></th>
                <th>Time<small>min</small></th>
                <th class="navlog__grp-sep">Fuel<br>per hour<small>${fuelRateLabel()}</small></th>
                <th>Fuel<br>used<small>${fuelUnitLabel()}</small></th>
                <th>Fuel<br>rem.<small>${fuelUnitLabel()}</small></th>
                <th></th>
            </tr>
        `;
    }

    function inputCell(rowIndex, key, label, extraClass, rawValue) {
        const cls = extraClass ? `navlog__in ${extraClass}` : "navlog__in";
        const val = key === "cpn" ? escapeHtml(rawValue) : escapeHtml(rawValue === "" ? "" : String(rawValue));
        const extraAttrs = key === "cpn"
            ? `type="text" maxlength="10" autocomplete="off" spellcheck="false"`
            : `type="text" inputmode="decimal" dir="ltr" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"`;
        return `<input class="${cls}" data-row="${rowIndex}" data-key="${key}" aria-label="${label}" value="${val}" ${extraAttrs}>`;
    }

    // Build table body (Departure row + leg rows + Total row)
    function renderBody() {
        const cas = state.iasenable;
        const fobColSpan = cas ? 16 : 14;
        const midBlankSpan = cas ? 13 : 11;

        let html = `
            <tr class="navlog__start">
                <td class="navlog__name">
                    <input class="navlog__in navlog__in--cpn" id="dep-input" type="text" maxlength="10"
                        placeholder="Departure" aria-label="Departure" autocomplete="off" spellcheck="false"
                        value="${escapeHtml(state.from)}">
                </td>
                <td class="navlog__fob-label" colspan="${fobColSpan}">Fuel on board (${fuelUnitLabel()})</td>
                <td>
                    <input class="navlog__in" id="fob-input" type="text" inputmode="decimal" dir="ltr"
                        aria-label="Fuel on board" autocomplete="off" autocorrect="off" autocapitalize="off"
                        spellcheck="false" value="${escapeHtml(fmtFuelInput(state.tank))}">
                </td>
                <td class="navlog__act"></td>
            </tr>
        `;

        for (let i = 0; i < state.list.length; i++) {
            const r = state.list[i];
            html += `
                <tr class="navlog__leg" data-row-index="${i}">
                    <td class="navlog__name">${inputCell(i, "cpn", "Check point name", "navlog__in--cpn", r.cpn)}</td>
                    <td class="navlog__grp-sep">${inputCell(i, "c", "True course", "", r.c)}</td>
                    <td>${inputCell(i, "alt", "Alt.", "", r.alt)}</td>
                    ${cas ? `
                    <td class="navlog__grp-sep">${inputCell(i, "oat", "Outs. air temp.", "", r.oat)}</td>
                    <td>${inputCell(i, "ias", "Cal. air spd", "", r.ias)}</td>
                    <td class="navlog__found" data-out="${i}-tas"></td>
                    ` : `
                    <td class="navlog__grp-sep">${inputCell(i, "tas", "True air spd", "", r.tasTyped !== "" ? r.tasTyped : r.tas)}</td>
                    `}
                    <td class="navlog__grp-sep">${inputCell(i, "wd", "True wind dir", "", r.wd)}</td>
                    <td>${inputCell(i, "ws", "Wind spd", "", r.ws)}</td>
                    <td class="navlog__found" data-out="${i}-wca"></td>
                    <td class="navlog__grp-sep navlog__found" data-out="${i}-h"></td>
                    <td>${inputCell(i, "var", "Mag var", "", r.var)}</td>
                    <td class="navlog__found" data-out="${i}-mh"></td>
                    <td>${inputCell(i, "dev", "Mag dev", "", r.dev)}</td>
                    <td class="navlog__found navlog__found--steer" data-out="${i}-ch"></td>
                    <td class="navlog__grp-sep">${inputCell(i, "dist", "Dist", "", r.dist)}</td>
                    <td class="navlog__found" data-out="${i}-gs"></td>
                    <td class="navlog__found navlog__found--steer" data-out="${i}-time"></td>
                    <td class="navlog__grp-sep">${inputCell(i, "fph", "Fuel per hour", "", fmtFuelInput(r.fph))}<span class="navlog__est" data-est="${i}" hidden>est</span></td>
                    <td class="navlog__found" data-out="${i}-fused"></td>
                    <td class="navlog__found navlog__found--steer" data-out="${i}-frem"></td>
                    <td class="navlog__act">
                        <button type="button" class="navlog__dots" data-menu-row="${i}"
                            aria-label="Line ${i + 1}: insert, move or delete" aria-haspopup="menu">···</button>
                    </td>
                </tr>
            `;
        }

        html += `
            <tr class="navlog__total">
                <td class="navlog__name">Total</td>
                <td colspan="${midBlankSpan}"></td>
                <td id="tot-dist"></td>
                <td></td>
                <td id="tot-time"></td>
                <td></td>
                <td id="tot-fused"></td>
                <td id="tot-frem"></td>
                <td class="navlog__act"></td>
            </tr>
        `;

        tbodyEl.innerHTML = html;
        updateOutputsInPlace();
    }

    // Patch calculated cells, carried placeholders, auto FF, totals, KPIs, and SVG without losing focus
    function updateOutputsInPlace() {
        const cas = state.iasenable;
        const baseCarry = cas ? CARRY_KEYS_ALWAYS : [...CARRY_KEYS_ALWAYS, "tas"];
        const carryKeys = state.pohAutoFf ? baseCarry.filter((k) => k !== "fph") : baseCarry;

        for (let i = 0; i < state.list.length; i++) {
            const r = state.list[i];
            const eff = computed.effective[i];
            const carried = state.carried[i] || [];

            // Update inherited placeholders
            for (let k = 0; k < carryKeys.length; k++) {
                const key = carryKeys[k];
                const input = tbodyEl.querySelector(`input[data-row="${i}"][data-key="${key}"]`);
                if (!input) continue;
                input.placeholder = carried.includes(key) && eff[key] !== null ? fmtNum(eff[key]) : "";
            }

            // Update Fuel per hour placeholder & auto/est styling in Auto FF mode
            const fphInput = tbodyEl.querySelector(`input[data-row="${i}"][data-key="fph"]`);
            const estEl = tbodyEl.querySelector(`[data-est="${i}"]`);
            if (fphInput) {
                const info = computed.autoFf[i];
                if (state.pohAutoFf) {
                    if (info && info.isAuto) {
                        fphInput.placeholder = fmtFixed(info.value, 1);
                        fphInput.classList.add("navlog__in--auto");
                        if (estEl) estEl.hidden = !info.extrapolated;
                    } else {
                        fphInput.placeholder = "";
                        fphInput.classList.remove("navlog__in--auto");
                        if (estEl) estEl.hidden = true;
                    }
                } else {
                    fphInput.classList.remove("navlog__in--auto");
                    if (estEl) estEl.hidden = true;
                }
            }

            // TAS cell in CAS mode
            if (cas) {
                const tasCell = tbodyEl.querySelector(`[data-out="${i}-tas"]`);
                if (tasCell) tasCell.textContent = r.tas !== "" ? String(r.tas) : "";
            }

            // WCA cell (or NO HDG chip)
            const wcaCell = tbodyEl.querySelector(`[data-out="${i}-wca"]`);
            if (wcaCell) {
                if (r.error) {
                    wcaCell.innerHTML = `<span class="chip chip--noh">NO HDG</span>`;
                } else {
                    wcaCell.textContent = r.wca !== null ? fmtSignedInt(r.wca) : "";
                }
            }

            const setOut = (key, text) => {
                const el = tbodyEl.querySelector(`[data-out="${i}-${key}"]`);
                if (el) el.textContent = text;
            };

            if (r.error) {
                setOut("h", "");
                setOut("mh", "");
                setOut("ch", "");
                setOut("gs", "");
                setOut("time", "");
                setOut("fused", "");
                setOut("frem", "");
            } else {
                setOut("h", r.h !== null ? pad3(r.h) : "");
                setOut("mh", r.mh !== null ? pad3(r.mh) : "");
                setOut("ch", r.ch !== null ? pad3(r.ch) : "");
                setOut("gs", r.gs !== null ? String(r.gs) : "");
                setOut("time", r.time !== null ? String(Math.round(r.time)) : "");
                setOut("fused", r.fused !== null ? fmtFixed(r.fused, 1) : "");

                const fremCell = tbodyEl.querySelector(`[data-out="${i}-frem"]`);
                if (fremCell) {
                    if (r.frem !== null) {
                        const valStr = fmtFixed(r.frem, 1);
                        let chipHtml = "";
                        if (r.frem < 0) {
                            chipHtml = `<span class="chip chip--out">OUT</span>`;
                        } else if (eff.fph !== null && r.frem < eff.fph) {
                            chipHtml = `<span class="chip chip--caution">LOW</span>`;
                        }
                        fremCell.innerHTML = `<span class="navlog__val">${valStr}</span>${chipHtml}`;
                    } else {
                        fremCell.textContent = "";
                    }
                }
            }
        }

        // Update Total row
        const t = computed.totals;
        document.getElementById("tot-dist").textContent = t.hasDist ? fmtDistSum(t.dist) : "";
        document.getElementById("tot-time").textContent = t.hasTime ? String(Math.round(t.time)) : "";
        document.getElementById("tot-fused").textContent = t.hasFused ? fmtFixed(t.fused, 1) : "";
        document.getElementById("tot-frem").textContent = t.hasFrem ? fmtFixed(t.frem, 1) : "";

        // Update Route KPI tiles
        if (t.hasDist) {
            kpiDist.innerHTML = `${Math.round(t.dist)}<span class="navlog-tile__unit">NM</span>`;
            if (t.anyError) {
                kpiDistNote.textContent = `${t.validLegs} of ${t.attemptedLegs} legs`;
            } else if (t.validLegs > 0) {
                kpiDistNote.textContent = `${t.validLegs} ${t.validLegs === 1 ? "leg" : "legs"}`;
            } else {
                kpiDistNote.textContent = "";
            }
        } else {
            kpiDist.textContent = "—";
            kpiDistNote.textContent = "";
        }

        if (t.hasTime) {
            const mins = Math.round(t.time);
            kpiTime.textContent = fmtHMM(t.time);
            kpiTimeNote.textContent = `${mins} ${mins === 1 ? "minute" : "minutes"}`;
        } else {
            kpiTime.textContent = "—";
            kpiTimeNote.textContent = "";
        }

        if (t.hasFused) {
            kpiFused.innerHTML = `${fmtFixed(t.fused, 1)}<span class="navlog-tile__unit">${fuelUnitLabel()}</span>`;
            kpiFusedNote.textContent = "";
        } else {
            kpiFused.textContent = "—";
            kpiFusedNote.textContent = "";
        }

        if (t.hasFrem) {
            kpiFrem.innerHTML = `${fmtFixed(t.frem, 1)}<span class="navlog-tile__unit">${fuelUnitLabel()}</span>`;
            if (t.frem < 0) {
                kpiFremNote.textContent = "Out of fuel";
            } else if (t.lastFph !== null && t.lastFph > 0) {
                const moreMinutes = (t.frem / t.lastFph) * 60;
                kpiFremNote.textContent = `${fmtHMM(moreMinutes)} more at ${fmtFixed(t.lastFph, 1)} ${fuelRateLabel()}`;
            } else {
                kpiFremNote.textContent = "";
            }
        } else {
            kpiFrem.textContent = "—";
            kpiFremNote.textContent = "";
        }

        renderRouteDiagram(planEl, false);
    }

    // North-up top-down SVG route diagram matching E6BX
    function buildRouteSvg(forPrint) {
        const legs = computed.routeLegs;
        if (legs.length === 0) return "";

        const width = forPrint ? 680 : Math.max(320, Math.min(1180, planEl.clientWidth || 900));
        const height = forPrint ? 230 : (width < 520 ? 310 : 320);

        const isCompact = width < 520;
        const padX = isCompact ? 56 : 82;
        const padY = isCompact ? 56 : 58;

        // Build polyline points in true NM space (x = east, y = -north)
        const pts = [{ x: 0, y: 0, label: state.from || "DEP", cumTime: null }];
        let cx = 0;
        let cy = 0;
        for (let i = 0; i < legs.length; i++) {
            const rad = (legs[i].tc * Math.PI) / 180;
            cx += Math.sin(rad) * legs[i].dist;
            cy -= Math.cos(rad) * legs[i].dist;
            pts.push({ x: cx, y: cy, label: legs[i].cpn, cumTime: legs[i].cumTime });
        }

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of pts) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        }

        const spanX = Math.max(1, maxX - minX);
        const spanY = Math.max(1, maxY - minY);
        const scale = Math.min((width - padX * 2) / spanX, (height - padY * 2) / spanY);

        const drawW = (maxX - minX) * scale;
        const drawH = (maxY - minY) * scale;
        const offX = (width - drawW) / 2 - minX * scale;
        const offY = (height - drawH) / 2 - minY * scale;

        const screen = pts.map((p) => ({
            x: p.x * scale + offX,
            y: p.y * scale + offY,
            label: p.label,
            cumTime: p.cumTime
        }));

        const strokeLine = forPrint ? "#111111" : "#f1f5f9";
        const bgPoint = forPrint ? "#ffffff" : "#18222d";
        const textMain = forPrint ? "#111111" : "#f1f5f9";
        const textMuted = forPrint ? "#444444" : "#94a3b5";
        const accent = forPrint ? "#c2410c" : "#ff6b2c";
        const pillBg = forPrint ? "#ffffff" : "#18222d";
        const windColor = forPrint ? "#0284c7" : "#38bdf8";

        let svg = `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="The route from above, north up" xmlns="http://www.w3.org/2000/svg">`;

        // North arrow (top-left)
        const nx = 26;
        const ny = 18;
        svg += `
            <g transform="translate(${nx}, ${ny})">
                <line x1="0" y1="22" x2="0" y2="2" stroke="${textMuted}" stroke-width="1.3"/>
                <polyline points="-4,7 0,1 4,7" fill="none" stroke="${textMuted}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
                <text x="0" y="36" text-anchor="middle" fill="${textMuted}" font-size="11" font-weight="600" font-family="system-ui, sans-serif">N</text>
            </g>
        `;

        // Route polyline
        const polyPoints = screen.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
        svg += `<polyline points="${polyPoints}" fill="none" stroke="${strokeLine}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;

        // Per-leg labels, CH pill, and wind vector arrow
        for (let i = 0; i < legs.length; i++) {
            const leg = legs[i];
            const a = screen[i];
            const b = screen[i + 1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len = Math.hypot(dx, dy);
            if (len < 1) continue;

            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;

            // Normal perpendicular to leg (pointing "left" of track)
            const ux = dx / len;
            const uy = dy / len;
            const px = -uy;
            const py = ux;

            // Keep pill on the upper/left visual side and distance label on the opposite side
            const flipSide = py > 0.25 ? -1 : 1;
            const pillSide = flipSide;
            const distSide = -flipSide;

            // Rotated angle kept right-side up
            let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (angle > 90 || angle < -90) angle += 180;

            const distText = len < 110
                ? `${fmtDistSum(leg.dist)} NM`
                : `${fmtDistSum(leg.dist)} NM · ${Math.round(leg.time)} min`;

            const dlx = mx + px * distSide * 15;
            const dly = my + py * distSide * 15;
            svg += `<text x="${dlx.toFixed(1)}" y="${dly.toFixed(1)}" transform="rotate(${angle.toFixed(1)} ${dlx.toFixed(1)} ${dly.toFixed(1)})" text-anchor="middle" dominant-baseline="middle" fill="${textMain}" font-size="${isCompact ? 11 : 11.5}" font-weight="500" font-family="system-ui, sans-serif">${escapeHtml(distText)}</text>`;

            // Heading badge (CH preferred, else MH, else TH)
            let hdgText = "";
            if (leg.ch !== null) hdgText = `CH ${pad3(leg.ch)}°`;
            else if (leg.mh !== null) hdgText = `MH ${pad3(leg.mh)}°`;
            else if (leg.h !== null) hdgText = `TH ${pad3(leg.h)}°`;

            if (hdgText) {
                const bx = mx + px * pillSide * 26;
                const by = my + py * pillSide * 26;
                const pw = isCompact ? 56 : 60;
                const ph = 20;
                svg += `
                    <g transform="translate(${bx.toFixed(1)}, ${by.toFixed(1)})">
                        <rect x="${-pw / 2}" y="${-ph / 2}" width="${pw}" height="${ph}" rx="4" fill="${pillBg}" stroke="${accent}" stroke-width="1.25"/>
                        <text x="0" y="1" text-anchor="middle" dominant-baseline="middle" fill="${textMain}" font-size="${isCompact ? 10 : 10.5}" font-weight="700" font-family="system-ui, sans-serif">${escapeHtml(hdgText)}</text>
                    </g>
                `;
            }

            // Wind arrow blowing TOWARDS (wd + 180)
            if (leg.wd !== null && leg.ws !== null && leg.ws > 0) {
                const wx = a.x + dx * 0.28 + px * pillSide * 24;
                const wy = a.y + dy * 0.28 + py * pillSide * 24;
                const blowDeg = (leg.wd + 180) % 360;
                const blowRad = (blowDeg * Math.PI) / 180;
                const vx = Math.sin(blowRad);
                const vy = -Math.cos(blowRad);
                const half = 10;
                const x1 = wx - vx * half;
                const y1 = wy - vy * half;
                const x2 = wx + vx * half;
                const y2 = wy + vy * half;
                // Arrowhead wings
                const headLen = 5.5;
                const wingAngle = 0.52;
                const ax1 = x2 - (vx * Math.cos(wingAngle) - vy * Math.sin(wingAngle)) * headLen;
                const ay1 = y2 - (vx * Math.sin(wingAngle) + vy * Math.cos(wingAngle)) * headLen;
                const ax2 = x2 - (vx * Math.cos(-wingAngle) - vy * Math.sin(-wingAngle)) * headLen;
                const ay2 = y2 - (vx * Math.sin(-wingAngle) + vy * Math.cos(-wingAngle)) * headLen;

                svg += `
                    <g>
                        <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${windColor}" stroke-width="1.9" stroke-linecap="round"/>
                        <polyline points="${ax1.toFixed(1)},${ay1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${ax2.toFixed(1)},${ay2.toFixed(1)}" fill="none" stroke="${windColor}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
                    </g>
                `;
            }
        }

        // Checkpoints and cumulative elapsed times
        for (let i = 0; i < screen.length; i++) {
            const p = screen[i];
            const isEnd = i === 0 || i === screen.length - 1;
            svg += isEnd
                ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${strokeLine}"/>`
                : `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${bgPoint}" stroke="${strokeLine}" stroke-width="2"/>`;

            // Offset label neatly away from adjacent points
            let lx = p.x;
            let ly = p.y - 16;
            let anchor = "middle";

            if (i === 0 && screen.length > 1) {
                const next = screen[1];
                if (next.x >= p.x) {
                    lx = p.x - 10;
                    ly = p.y + 4;
                    anchor = "end";
                } else {
                    lx = p.x + 10;
                    ly = p.y + 4;
                    anchor = "start";
                }
            } else if (i === screen.length - 1) {
                const prev = screen[i - 1];
                ly = p.y < prev.y ? p.y - 16 : p.y + 18;
            } else {
                const prev = screen[i - 1];
                const next = screen[i + 1];
                const avgY = (prev.y + next.y) / 2;
                ly = p.y >= avgY ? p.y + 18 : p.y - 20;
            }

            // Clamp within SVG bounds
            ly = Math.max(16, Math.min(height - 20, ly));

            svg += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="${textMain}" font-size="${isCompact ? 11 : 12}" font-weight="700" font-family="system-ui, sans-serif">${escapeHtml(p.label)}</text>`;
            if (p.cumTime !== null) {
                svg += `<text x="${lx.toFixed(1)}" y="${(ly + 13).toFixed(1)}" text-anchor="${anchor}" fill="${textMuted}" font-size="10.5" font-family="system-ui, sans-serif">${escapeHtml(fmtHMM(p.cumTime))}</text>`;
            }
        }

        svg += `</svg>`;
        return svg;
    }

    function renderRouteDiagram(container, forPrint) {
        const svg = buildRouteSvg(forPrint);
        if (!svg) {
            container.innerHTML = `<p class="navlog-plan__empty">Drawn once a line has its course, speed and distance.</p>`;
            return;
        }
        container.innerHTML = svg;
    }

    // Build dedicated print sheet HTML
    function buildPrintSheet() {
        const cas = state.iasenable;
        const activeRows = [];
        for (let i = 0; i < state.list.length; i++) {
            const r = state.list[i];
            if (r.cpn || r.c !== "" || r.dist !== "" || r.alt !== "" || r.tas !== "" || r.ias !== "" || r.fph !== "") {
                activeRows.push(i);
            }
        }

        const lastCpn = activeRows.length > 0 ? state.list[activeRows[activeRows.length - 1]].cpn : "";
        const routeStr = state.from && lastCpn
            ? `${state.from} \u2192 ${lastCpn}`
            : (state.from || lastCpn || "");

        const speedCols = cas ? 3 : 1;
        const midBlank = cas ? 13 : 11;
        const t = computed.totals;

        let rowsHtml = `
            <tr>
                <td class="paper__left"><strong>${escapeHtml(state.from)}</strong></td>
                <td colspan="${cas ? 16 : 14}" style="text-align:right;color:#555;">Fuel on board (${fuelUnitLabel()})</td>
                <td class="paper__found">${escapeHtml(fmtFuelInput(state.tank))}</td>
                <td class="paper__write"></td>
            </tr>
        `;

        const indicesToPrint = activeRows.length > 0 ? activeRows : [0];
        for (const i of indicesToPrint) {
            const r = state.list[i];
            const eff = computed.effective[i];
            const wcaText = r.error ? "NO HDG" : fmtSignedInt(r.wca);
            const fremText = r.error
                ? ""
                : (r.frem !== null
                    ? `${fmtFixed(r.frem, 1)}${r.frem < 0 ? " OUT" : (eff.fph !== null && r.frem < eff.fph ? " LOW" : "")}`
                    : "");

            rowsHtml += `
                <tr>
                    <td class="paper__left">${escapeHtml(r.cpn)}</td>
                    <td>${escapeHtml(fmtNum(eff.c))}</td>
                    <td>${escapeHtml(fmtNum(eff.alt))}</td>
                    ${cas ? `
                    <td>${escapeHtml(fmtNum(eff.oat))}</td>
                    <td>${escapeHtml(fmtNum(eff.ias))}</td>
                    <td class="paper__found">${escapeHtml(r.tas !== "" ? String(r.tas) : "")}</td>
                    ` : `
                    <td>${escapeHtml(fmtNum(eff.tas))}</td>
                    `}
                    <td>${escapeHtml(fmtNum(eff.wd))}</td>
                    <td>${escapeHtml(fmtNum(eff.ws))}</td>
                    <td class="paper__found">${escapeHtml(wcaText)}</td>
                    <td class="paper__found">${escapeHtml(r.error ? "" : pad3(r.h))}</td>
                    <td>${escapeHtml(fmtNum(eff.var))}</td>
                    <td class="paper__found">${escapeHtml(r.error ? "" : pad3(r.mh))}</td>
                    <td>${escapeHtml(fmtNum(eff.dev))}</td>
                    <td class="paper__found">${escapeHtml(r.error ? "" : pad3(r.ch))}</td>
                    <td>${escapeHtml(fmtNum(eff.dist))}</td>
                    <td class="paper__found">${escapeHtml(r.error || r.gs === null ? "" : String(r.gs))}</td>
                    <td class="paper__found">${escapeHtml(r.error || r.time === null ? "" : String(Math.round(r.time)))}</td>
                    <td class="paper__write"></td>
                    <td>${escapeHtml(eff.fph !== null ? fmtFixed(eff.fph, 1) : "")}</td>
                    <td class="paper__found">${escapeHtml(r.error || r.fused === null ? "" : fmtFixed(r.fused, 1))}</td>
                    <td class="paper__found">${escapeHtml(fremText)}</td>
                    <td class="paper__write"></td>
                </tr>
            `;
        }

        rowsHtml += `
            <tr class="paper__total">
                <td class="paper__left">Total</td>
                <td colspan="${midBlank}"></td>
                <td>${escapeHtml(t.hasDist ? fmtDistSum(t.dist) : "")}</td>
                <td></td>
                <td>${escapeHtml(t.hasTime ? String(Math.round(t.time)) : "")}</td>
                <td></td>
                <td></td>
                <td>${escapeHtml(t.hasFused ? fmtFixed(t.fused, 1) : "")}</td>
                <td>${escapeHtml(t.hasFrem ? fmtFixed(t.frem, 1) : "")}</td>
                <td></td>
            </tr>
        `;

        const svgHtml = buildRouteSvg(true);

        paperEl.innerHTML = `
            <div class="paper__head">
                <div>
                    <h1 class="paper__title">Navigation log</h1>
                    ${routeStr ? `<div class="paper__route">${escapeHtml(routeStr)}</div>` : ""}
                </div>
                <div class="paper__brand">${escapeHtml(location.host || "NavLog")}</div>
            </div>
            <div class="paper__meta">
                <span>Aircraft:</span>
                <span>Date:</span>
                <span>Time off:</span>
                <span>Pilot:</span>
            </div>
            <table class="paper__table">
                <thead>
                    <tr>
                        <th>Check point</th>
                        <th colspan="2">Leg</th>
                        <th colspan="${speedCols}">Speed</th>
                        <th colspan="3">Wind</th>
                        <th colspan="5">Heading</th>
                        <th colspan="4">Distance and time</th>
                        <th colspan="4">Fuel</th>
                    </tr>
                    <tr>
                        <th class="paper__left">To</th>
                        <th>TC °</th>
                        <th>Alt ft</th>
                        ${cas ? `<th>OAT °C</th><th>CAS kt</th><th>TAS kt</th>` : `<th>TAS kt</th>`}
                        <th>WD °</th>
                        <th>WS kt</th>
                        <th>WCA °</th>
                        <th>TH °</th>
                        <th>Var W+ E−</th>
                        <th>MH °</th>
                        <th>Dev °</th>
                        <th>CH °</th>
                        <th>Dist NM</th>
                        <th>GS kt</th>
                        <th>Time min</th>
                        <th>Actual time</th>
                        <th>Fuel/hr (${fuelRateLabel()})</th>
                        <th>Fuel used (${fuelUnitLabel()})</th>
                        <th>Fuel rem. (${fuelUnitLabel()})</th>
                        <th>Actual fuel</th>
                    </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
            </table>
            <div class="paper__bottom">
                <div class="paper__left-col">
                    <div class="paper__totals">
                        <div class="paper__tile">
                            <div class="paper__tile-label">Distance</div>
                            <div class="paper__tile-value">${t.hasDist ? `${Math.round(t.dist)} NM` : "—"}</div>
                            <div class="paper__tile-note">${escapeHtml(kpiDistNote.textContent)}</div>
                        </div>
                        <div class="paper__tile">
                            <div class="paper__tile-label">Time</div>
                            <div class="paper__tile-value">${t.hasTime ? fmtHMM(t.time) : "—"}</div>
                            <div class="paper__tile-note">${escapeHtml(kpiTimeNote.textContent)}</div>
                        </div>
                        <div class="paper__tile">
                            <div class="paper__tile-label">Fuel used</div>
                            <div class="paper__tile-value">${t.hasFused ? `${fmtFixed(t.fused, 1)} ${fuelUnitLabel()}` : "—"}</div>
                        </div>
                        <div class="paper__tile">
                            <div class="paper__tile-label">Fuel at the end</div>
                            <div class="paper__tile-value">${t.hasFrem ? `${fmtFixed(t.frem, 1)} ${fuelUnitLabel()}` : "—"}</div>
                            <div class="paper__tile-note">${escapeHtml(kpiFremNote.textContent)}</div>
                        </div>
                    </div>
                    ${svgHtml ? `<div class="paper__svg">${svgHtml}</div>` : ""}
                </div>
                <div class="paper__notes">
                    <div class="paper__notes-title">Notes</div>
                </div>
            </div>
        `;
    }

    function fullRender() {
        iasToggle.checked = state.iasenable;
        iasNote.hidden = !state.iasenable;
        pohToggle.checked = state.pohAutoFf;
        interpWrap.hidden = !state.pohAutoFf;
        ffInterpToggle.checked = state.interpolateFf;
        interpNote.textContent = state.interpolateFf ? "interpolated" : "conservative bracket";

        const isL = state.fuelUnit === "L";
        unitGalBtn.classList.toggle("navlog__unit-btn--active", !isL);
        unitGalBtn.setAttribute("aria-pressed", String(!isL));
        unitLBtn.classList.toggle("navlog__unit-btn--active", isL);
        unitLBtn.setAttribute("aria-pressed", String(isL));

        recompute();
        renderHeader();
        renderBody();
    }

    // Popover menu handling
    function closeRowMenu() {
        rowMenu.hidden = true;
        menuRowIndex = -1;
    }

    function openRowMenu(btn, index) {
        if (menuRowIndex === index && !rowMenu.hidden) {
            closeRowMenu();
            return;
        }
        menuRowIndex = index;
        const upBtn = rowMenu.querySelector('[data-action="up"]');
        const downBtn = rowMenu.querySelector('[data-action="down"]');
        upBtn.disabled = index === 0;
        downBtn.disabled = index === state.list.length - 1;

        rowMenu.hidden = false;
        const rect = btn.getBoundingClientRect();
        const menuW = rowMenu.offsetWidth;
        const menuH = rowMenu.offsetHeight;

        let left = rect.right - menuW;
        if (left < 8) left = 8;
        if (left + menuW > window.innerWidth - 8) left = window.innerWidth - menuW - 8;

        let top = rect.bottom + 6;
        if (top + menuH > window.innerHeight - 8) {
            top = Math.max(8, rect.top - menuH - 6);
        }

        rowMenu.style.left = `${left}px`;
        rowMenu.style.top = `${top}px`;
    }

    // Event delegation for inputs inside tbody
    tbodyEl.addEventListener("input", (e) => {
        const target = e.target;
        if (!(target instanceof HTMLInputElement)) return;

        if (target.id === "dep-input") {
            state.from = target.value.slice(0, 10);
            saveToStorage();
            renderRouteDiagram(planEl, false);
            return;
        }

        if (target.id === "fob-input") {
            state.tank = sanitizeNumberField(target.value);
            recompute();
            updateOutputsInPlace();
            return;
        }

        const rowIdx = Number(target.dataset.row);
        const key = target.dataset.key;
        if (!Number.isInteger(rowIdx) || !key || !state.list[rowIdx]) return;

        if (key === "cpn") {
            state.list[rowIdx].cpn = target.value.slice(0, 10);
        } else if (key === "tas") {
            const val = sanitizeNumberField(target.value);
            state.list[rowIdx].tasTyped = val;
            state.list[rowIdx].tas = val;
        } else {
            state.list[rowIdx][key] = sanitizeNumberField(target.value);
        }

        recompute();
        updateOutputsInPlace();
    });

    // Click handler for row action dots
    tbodyEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-menu-row]");
        if (!btn) return;
        e.stopPropagation();
        openRowMenu(btn, Number(btn.dataset.menuRow));
    });

    // Row menu actions
    rowMenu.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-action]");
        if (!btn || btn.disabled || menuRowIndex < 0) return;

        const action = btn.dataset.action;
        const idx = menuRowIndex;
        closeRowMenu();

        if (action === "insert") {
            state.list.splice(idx, 0, makeEmptyRow());
        } else if (action === "up" && idx > 0) {
            const tmp = state.list[idx - 1];
            state.list[idx - 1] = state.list[idx];
            state.list[idx] = tmp;
        } else if (action === "down" && idx < state.list.length - 1) {
            const tmp = state.list[idx + 1];
            state.list[idx + 1] = state.list[idx];
            state.list[idx] = tmp;
        } else if (action === "delete") {
            if (state.list.length === 1) {
                state.list[0] = makeEmptyRow();
            } else {
                state.list.splice(idx, 1);
            }
        }

        fullRender();
    });

    // Dismiss row menu on outside click, Escape, scroll, or resize
    document.addEventListener("click", (e) => {
        if (!rowMenu.hidden && !rowMenu.contains(e.target)) {
            closeRowMenu();
        }
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !rowMenu.hidden) {
            closeRowMenu();
        }
    });

    window.addEventListener("resize", () => {
        closeRowMenu();
        renderRouteDiagram(planEl, false);
    });

    // Sticky column shadow when horizontally scrolled
    scrollWrap.addEventListener("scroll", () => {
        scrollWrap.classList.toggle("navlog__scroll--moved", scrollWrap.scrollLeft > 2);
        closeRowMenu();
    }, { passive: true });

    // Toolbar: CAS toggle
    iasToggle.addEventListener("change", () => {
        const enable = iasToggle.checked;
        if (!enable && state.pohAutoFf) {
            state.pohAutoFf = false;
        }
        if (enable && !state.iasenable) {
            // Preserve typed TAS before switching to computed CAS→TAS
            for (const row of state.list) {
                row.tasTyped = row.tas;
            }
        } else if (!enable && state.iasenable) {
            // Restore typed TAS when turning CAS mode off
            for (const row of state.list) {
                row.tas = row.tasTyped !== "" ? row.tasTyped : "";
            }
        }
        state.iasenable = enable;
        fullRender();
    });

    // Toolbar: Auto FF (C172S) toggle — auto-enables CAS mode since CAS->TAS is required
    pohToggle.addEventListener("change", () => {
        const enable = pohToggle.checked;
        state.pohAutoFf = enable;
        if (enable && !state.iasenable) {
            for (const row of state.list) {
                row.tasTyped = row.tas;
            }
            state.iasenable = true;
        }
        fullRender();
    });

    // Toolbar: Interpolate FF vs conservative bracket toggle
    ffInterpToggle.addEventListener("change", () => {
        state.interpolateFf = ffInterpToggle.checked;
        interpNote.textContent = state.interpolateFf ? "interpolated" : "conservative bracket";
        recompute();
        updateOutputsInPlace();
    });

    // Toolbar: Fuel unit conversion (US gal <-> L), converting entered fields in place
    function setFuelUnit(newUnit) {
        if (newUnit === state.fuelUnit) return;
        const factor = newUnit === "L" ? GAL_TO_L : 1 / GAL_TO_L;
        const convertVal = (v) => {
            const n = toNum(v);
            if (n === null) return "";
            return Number((n * factor).toFixed(6));
        };

        state.tank = convertVal(state.tank);
        for (const row of state.list) {
            row.fph = convertVal(row.fph);
        }
        state.fuelUnit = newUnit;
        fullRender();
    }

    unitGalBtn.addEventListener("click", () => setFuelUnit("gal"));
    unitLBtn.addEventListener("click", () => setFuelUnit("L"));

    // Add New Line
    btnAddLine.addEventListener("click", () => {
        state.list.push(makeEmptyRow());
        fullRender();
        const lastInput = tbodyEl.querySelector(`input[data-row="${state.list.length - 1}"][data-key="cpn"]`);
        if (lastInput) lastInput.focus();
    });

    // Reverse Route: flip active legs, shift true courses by 180°, preserve carry-down values
    function reverseRoute() {
        recompute();

        let lastActive = -1;
        for (let i = state.list.length - 1; i >= 0; i--) {
            if (rowHasFlightInput(state.list[i])) {
                lastActive = i;
                break;
            }
        }

        if (lastActive < 0) {
            showStatus("Add at least one leg before reversing the route.", true);
            return;
        }

        const activeCount = lastActive + 1;
        const checkpoints = [state.from];
        for (let i = 0; i < activeCount; i++) {
            checkpoints.push(state.list[i].cpn);
        }

        const baseCarry = state.iasenable
            ? CARRY_KEYS_ALWAYS
            : [...CARRY_KEYS_ALWAYS, "tas"];
        const carryKeys = state.pohAutoFf
            ? baseCarry.filter((k) => k !== "fph")
            : baseCarry;

        // Snapshot effective values so carried fields are preserved in reverse order
        const reversedRows = [];
        const prevCarry = {};
        for (let i = activeCount - 1; i >= 0; i--) {
            const eff = computed.effective[i];
            const src = state.list[i];
            const newRow = makeEmptyRow();

            // Checkpoint at the end of this reversed leg is the old leg's start
            newRow.cpn = checkpoints[i];
            newRow.c = eff.c !== null ? wrap360(eff.c + 180) : "";
            newRow.dist = eff.dist !== null ? eff.dist : "";

            // Preserve all carry-down fields, omitting redundant duplicates so carry-down stays clean
            for (const key of carryKeys) {
                const val = eff[key];
                if (val !== null && val !== undefined) {
                    if (prevCarry[key] !== val) {
                        newRow[key] = val;
                    }
                    prevCarry[key] = val;
                }
            }

            // In Auto FF mode, preserve only explicit manual fph overrides
            if (state.pohAutoFf && src.fph !== "") {
                newRow.fph = src.fph;
            }

            if (state.iasenable) {
                newRow.tasTyped = src.tasTyped;
            } else {
                newRow.tasTyped = newRow.tas;
            }

            reversedRows.push(newRow);
        }

        const newFrom = checkpoints[activeCount];
        const trailingBlanks = state.list.slice(activeCount).map(() => makeEmptyRow());

        state.from = newFrom;
        state.list = [...reversedRows, ...trailingBlanks];
        fullRender();

        const newDest = reversedRows[reversedRows.length - 1].cpn;
        const summary = newFrom && newDest ? ` (${newFrom} \u2192 ${newDest})` : "";
        showStatus(`Route reversed${summary}`, false);
    }

    // Reverse Route button
    btnReverse.addEventListener("click", reverseRoute);

    // Build save filename: "departure-lastcheckpoint.e6bxnavlog"
    function getSaveFileName() {
        const clean = (s) => String(s || "")
            .trim()
            .replace(/[\\/:*?"<>|]+/g, "")
            .replace(/\s+/g, "-");

        const dep = clean(state.from);
        let last = "";
        for (let i = state.list.length - 1; i >= 0; i--) {
            const cpn = clean(state.list[i].cpn);
            if (cpn) {
                last = cpn;
                break;
            }
        }

        if (dep && last) return `${dep}-${last}.e6bxnavlog`;
        if (dep) return `${dep}.e6bxnavlog`;
        if (last) return `${last}.e6bxnavlog`;
        return FILE_NAME;
    }

    // Save (.e6bxnavlog — Base64-encoded JSON matching E6BX)
    btnSave.addEventListener("click", () => {
        recompute();
        const fileName = getSaveFileName();
        const payload = encodeBase64Utf8(JSON.stringify(state));
        const blob = new Blob([payload], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showStatus(`Saved ${fileName}`, false);
    });

    // Load (.e6bxnavlog — supports Base64 JSON or raw JSON)
    btnLoad.addEventListener("click", () => {
        fileInput.value = "";
        fileInput.click();
    });

    fileInput.addEventListener("change", () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            try {
                const text = String(reader.result || "").trim();
                let parsed;
                try {
                    parsed = JSON.parse(decodeBase64Utf8(text));
                } catch (_b64Err) {
                    parsed = JSON.parse(text);
                }
                if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.list)) {
                    throw new Error("Invalid navlog file format.");
                }
                state = normalizeState(parsed);
                fullRender();
                showStatus(`Loaded ${file.name}`, false);
            } catch (_err) {
                showStatus("Could not load file. Please select a valid .e6bxnavlog file.", true);
            }
        };
        reader.onerror = () => {
            showStatus("Failed to read the selected file.", true);
        };
        reader.readAsText(file);
    });

    // Print
    btnPrint.addEventListener("click", () => {
        buildPrintSheet();
        document.documentElement.classList.add("navlog-on-paper");
        window.print();
    });

    window.addEventListener("afterprint", () => {
        document.documentElement.classList.remove("navlog-on-paper");
    });

    // Reset (immediate, no confirmation dialog, matches E6BX)
    btnReset.addEventListener("click", () => {
        closeRowMenu();
        state = makeDefaultState();
        fullRender();
    });

    // Initial render
    fullRender();
}());
