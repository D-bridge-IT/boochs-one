// Boochs One — Steuer-Schätzung (Deutschland). Reine Funktionen, kein DOM, kein Netzwerk.
// Vereinfachtes Modell zur Orientierung, kein Steuerbescheid. Tarif § 32a EStG, übernommen aus FinFry.
(function (root) {
  'use strict';

  const YEARS = [2026, 2025, 2024];
  // gfb = Grundfreibetrag; z1..z3 = Zonengrenzen; a..e = Koeffizienten der Tarifformel
  const PARAMS = {
    2024: { gfb: 11784, z1: 17005, z2: 66760, z3: 277825, a: 954.80, b: 181.19, c: 991.21, d: 10636.31, e: 18971.06,
            soliFrei: 18130, pendler1: 0.30, pendler2: 0.38, kfb: 9540, kindergeld: 3000, rvMax: 27566 },
    2025: { gfb: 12096, z1: 17443, z2: 68480, z3: 277825, a: 932.30, b: 176.64, c: 1015.13, d: 10911.92, e: 19246.67,
            soliFrei: 19950, pendler1: 0.30, pendler2: 0.38, kfb: 9600, kindergeld: 3060, rvMax: 29344 },
    2026: { gfb: 12348, z1: 17799, z2: 69878, z3: 277825, a: 914.51, b: 173.10, c: 1034.87, d: 11135.63, e: 19470.38,
            soliFrei: 20350, pendler1: 0.38, pendler2: 0.38, kfb: 9756, kindergeld: 3108, rvMax: 30826 },
  };
  const C = { anp: 1230, hoDay: 6, hoMax: 1260, saPausch: 36, gewFrei: 24500, gewMess: 0.035,
              kleinPrev: 25000, kleinNow: 100000, kmBiz: 0.30, iabRate: 0.5, iabMax: 200000,
              handwRate: 0.2, handwMax: 1200, hausRate: 0.2, hausMax: 4000, spendenRate: 0.2, agbT1: 15340, agbT2: 51130,
              vereinFrei: 5000, kst: 0.15, soli: 0.055, abgelt: 0.25, hebesatzNeuss: 455 };

  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

  function tariff(zve, P) {
    const x = Math.floor(Math.max(0, zve));
    let t;
    if (x <= P.gfb) t = 0;
    else if (x <= P.z1) { const y = (x - P.gfb) / 10000; t = (P.a * y + 1400) * y; }
    else if (x <= P.z2) { const z = (x - P.z1) / 10000; t = (P.b * z + 2397) * z + P.c; }
    else if (x <= P.z3) t = 0.42 * x - P.d;
    else t = 0.45 * x - P.e;
    return Math.floor(t);
  }
  /** Zumutbare Belastung (§ 33 Abs. 3 EStG), stufenweise berechnet */
  function zumutbar(gde, joint, kids) {
    const r = kids >= 3 ? [1, 1, 2] : kids >= 1 ? [2, 3, 4] : joint ? [4, 5, 6] : [5, 6, 7];
    const g = Math.max(0, gde);
    return (Math.min(g, C.agbT1) * r[0] + Math.max(0, Math.min(g, C.agbT2) - C.agbT1) * r[1] + Math.max(0, g - C.agbT2) * r[2]) / 100;
  }
  /** Einkommensteuer: Grundtarif oder Splitting */
  function incomeTax(zve, year, joint) {
    const P = PARAMS[year];
    return joint ? 2 * tariff(zve / 2, P) : tariff(zve, P);
  }

  /**
   * Natürliche Person: Arbeitnehmer und/oder Selbstständige.
   * f: year, joint, kids, church (0|8|9), lohn, lst, km, days, ho, wkExtra, kv, rv,
   *    bizKind ('frei'|'gew'), einnahmen, ausgaben, klein, hebesatz, vz
   */
  function calcPerson(f) {
    const year = PARAMS[f.year] ? Number(f.year) : 2025, P = PARAMS[year];
    const joint = !!f.joint, n = joint ? 2 : 1, kids = Math.max(0, Math.floor(num(f.kids)));

    const lohn = Math.max(0, num(f.lohn));
    const pendler = num(f.days) * (Math.min(num(f.km), 20) * P.pendler1 + Math.max(num(f.km) - 20, 0) * P.pendler2);
    const ho = Math.min(num(f.ho) * C.hoDay, C.hoMax);
    const wkSum = pendler + ho + Math.max(0, num(f.arbm)) + Math.max(0, num(f.fortb)) + Math.max(0, num(f.wkExtra));
    const wkUsed = lohn > 0 ? Math.max(wkSum, C.anp) : 0;
    const lohnEink = Math.max(0, lohn - wkUsed);

    const einnahmen = Math.max(0, num(f.einnahmen)), ausgaben = Math.max(0, num(f.ausgaben));
    // Zusätzliche Betriebsausgaben: Fahrten mit dem Privatwagen, Homeoffice-Tagespauschale, Investitionsabzugsbetrag (§ 7g EStG)
    const hasBiz = einnahmen > 0 || ausgaben > 0;
    const bizExtra = !hasBiz ? 0 : Math.max(0, num(f.bizKm)) * C.kmBiz + Math.min(Math.max(0, num(f.bizHo)) * C.hoDay, C.hoMax) +
      Math.min(Math.max(0, num(f.iab)), C.iabMax) * C.iabRate;
    const bizProfit = einnahmen - ausgaben - bizExtra;
    const isGew = f.bizKind === 'gew';

    const gde = lohnEink + bizProfit;
    const kv = Math.max(0, num(f.kv)), rv = Math.min(Math.max(0, num(f.rv)), P.rvMax * n);
    // Kinderbetreuung (§ 10 Abs. 1 Nr. 5 EStG): ab 2025 80 %, höchstens 4.800 € je Kind; davor 2/3, höchstens 4.000 €
    const kitaAbz = kids > 0 ? Math.min(Math.max(0, num(f.kita)) * (year >= 2025 ? 0.8 : 2 / 3), (year >= 2025 ? 4800 : 4000) * kids) : 0;
    const spendenAbz = Math.min(Math.max(0, num(f.spenden)), C.spendenRate * Math.max(0, gde));
    const sa = kv + rv + Math.max(C.saPausch * n, kitaAbz + spendenAbz);
    const zb = zumutbar(gde, joint, kids), agbAbz = Math.max(0, Math.max(0, num(f.krank)) - zb);
    const zve = Math.max(0, Math.floor(gde - sa - agbAbz));

    // Kinder: Kindergeld oder Kinderfreibetrag (Günstigerprüfung)
    const share = joint ? 1 : 0.5;
    const kfbTotal = kids * P.kfb * share, kgTotal = kids * P.kindergeld * share;
    const taxPlain = incomeTax(zve, year, joint), taxKfb = incomeTax(Math.max(0, zve - kfbTotal), year, joint);
    const kfbBetter = kids > 0 && taxPlain - taxKfb > kgTotal;
    const tariffTax = kfbBetter ? taxKfb + kgTotal : taxPlain;

    // Gewerbesteuer und Anrechnung nach § 35 EStG
    const hebesatz = num(f.hebesatz) || C.hebesatzNeuss;
    const messbetrag = isGew && bizProfit > C.gewFrei ? Math.floor((bizProfit - C.gewFrei) / 100) * 100 * C.gewMess : 0;
    const gewst = messbetrag * hebesatz / 100;
    const credit35 = Math.min(messbetrag * 4, gewst, tariffTax);

    // Steuerermäßigung § 35a EStG: Handwerker 20 % (höchstens 1.200 €), haushaltsnahe Dienste 20 % (höchstens 4.000 €)
    const red35a = Math.min(Math.min(Math.max(0, num(f.handw)) * C.handwRate, C.handwMax) + Math.min(Math.max(0, num(f.hausdl)) * C.hausRate, C.hausMax),
      Math.max(0, tariffTax - credit35));
    const est = Math.max(0, tariffTax - credit35 - red35a);
    const base = Math.max(0, taxKfb - credit35 - red35a);
    const soliFrei = P.soliFrei * n;
    const soli = base <= soliFrei ? 0 : Math.min(base * C.soli, (base - soliFrei) * 0.119);
    const church = num(f.church) ? base * num(f.church) / 100 : 0;

    const taxTotal = est + soli + church;
    const paid = Math.max(0, num(f.lst)) + Math.max(0, num(f.vz));
    const balance = taxTotal - paid; // > 0 Nachzahlung, < 0 Erstattung

    const kleinState = !f.klein || !einnahmen ? '' : einnahmen > C.kleinNow ? 'over' : einnahmen > C.kleinPrev ? 'next' : 'ok';

    return { year, joint, kids, lohn, wkUsed, wkSum, wkPauschal: lohn > 0 && wkSum <= C.anp, pendler, ho, lohnEink,
             bizExtra, kitaAbz, spendenAbz, agbAbz, zumutbar: zb, red35a,
             einnahmen, ausgaben, bizProfit, isGew, gde, sa, zve, kfbBetter, tariffTax, gewst, credit35,
             est, soli, church, taxTotal, paid, balance, kleinState,
             marginal: (incomeTax(zve + 1000, year, joint) - incomeTax(zve, year, joint)) / 1000,
             empty: !lohn && !einnahmen && !ausgaben };
  }

  /** Kapitalgesellschaft (GmbH, UG): f = { profit, hebesatz, aussch } */
  function calcCorp(f) {
    const profit = Math.floor(Math.max(0, num(f.profit)));
    const hebesatz = num(f.hebesatz) || C.hebesatzNeuss;
    const kst = profit * C.kst;
    const soli = kst * C.soli;
    const gewst = Math.floor(profit / 100) * 100 * C.gewMess * hebesatz / 100; // kein Freibetrag für Kapitalgesellschaften
    const total = kst + soli + gewst;
    const after = profit - total;
    const aussch = Math.min(Math.max(0, num(f.aussch)), Math.max(0, after));
    const kapTax = aussch * C.abgelt * (1 + C.soli);
    return { profit, hebesatz, kst, soli, gewst, total, after, rate: profit > 0 ? total / profit : 0,
             aussch, kapTax, netto: aussch - kapTax, empty: !profit };
  }

  /** Verein: f = { year, gemein, wgbEin, wgbGewinn, hebesatz }. Freigrenze § 64 Abs. 3 AO: 45.000 €, ab 2026 50.000 € */
  function calcVerein(f) {
    const ein = Math.max(0, num(f.wgbEin)), gewinn = Math.max(0, num(f.wgbGewinn)), gemein = !!f.gemein;
    const limit = Number(f.year) >= 2026 ? 50000 : 45000, frei = gemein && ein <= limit;
    const hebesatz = num(f.hebesatz) || C.hebesatzNeuss;
    const base = frei ? 0 : Math.max(0, Math.floor(gewinn - C.vereinFrei));
    const kst = base * C.kst, soli = kst * C.soli;
    const gewst = Math.floor(base / 100) * 100 * C.gewMess * hebesatz / 100;
    return { ein, gewinn, gemein, limit, frei, base, hebesatz, kst, soli, gewst, total: kst + soli + gewst, empty: !ein && !gewinn };
  }

  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function workday(y, m, d) { // Fristende am Wochenende → nächster Montag (§ 108 Abs. 3 AO), Feiertage nicht berücksichtigt
    const dt = new Date(y, m - 1, d);
    while (dt.getDay() === 0 || dt.getDay() === 6) dt.setDate(dt.getDate() + 1);
    return iso(dt);
  }
  /** Abgabefristen der Jahreserklärung (§ 149 AO); 2024 mit Berater: Übergangsfrist 30.04.2026 */
  function deadlines(year) {
    return { self: workday(year + 1, 7, 31), advisor: year === 2024 ? '2026-04-30' : workday(year + 2, 3, 0) };
  }

  root.BTax = { YEARS, PARAMS, C, incomeTax, zumutbar, calcPerson, calcCorp, calcVerein, deadlines };
})(typeof window !== 'undefined' ? window : globalThis);
