(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var data = window.SHELTERS || []; // [lat, lng, type, name, address, city]
  var TYPES = ["ที่หลบภัยสาธารณะ", "พื้นที่ป้องกัน (อาจเป็นตู้คอนกรีต)", "สถานีรถไฟใต้ดิน", "อาจไม่เปิดให้คนทั่วไป"];
  var RESTRICTED = 3;
  var MAX_ERR = 200;   // metres of GPS error beyond which distances would mislead
  var NEAR = 1000;     // never auto-route to a public shelter farther than this
  var MINE_MAX = 3000; // a point the user saved is trusted farther out, but not beyond walking range
  var STALE = 15000, EXPIRE = 120000; // ms without a fresh fix: show that the position is old, then stop using it
  var CITIES = [["เยรูซาเลม", 31.778, 35.22], ["เทลอาวีฟ", 32.0853, 34.7818], ["ไฮฟา", 32.8, 34.99], ["เบียร์เชวา", 31.252, 34.791],
    ["อัชเคลอน", 31.669, 34.574], ["อัชโดด", 31.801, 34.65], ["สเดโรต", 31.525, 34.596], ["เนทันยา", 32.329, 34.857],
    ["นาฮารียา", 33.006, 35.095], ["อาฟูลา", 32.607, 35.29], ["เอลัต", 29.556, 34.952]];
  var BAG = ["พาสปอร์ตและเอกสารสำคัญในซองกันน้ำ", "น้ำดื่มและอาหารแห้ง", "พาวเวอร์แบงก์และสายชาร์จ", "ไฟฉายและถ่านสำรอง", "ชุดปฐมพยาบาลและยาประจำตัว", "เงินสดสำรอง"];
  var ROUTER = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/";

  var here = null, watch = null, resumeLater = false, follow = true;
  var picked = null;   // target chosen by hand; null means "nearest"
  var target = null, route = null, routeSeq = 0, lastRequest = 0;
  var memory = {};
  var geoProblem = "", routeFailedAt = 0, polling = false, lastPoll = 0, lastLevel = 0, framedFor = "", centred = false;

  /* ---------- storage ---------- */
  function read(key) {
    try { var v = JSON.parse(localStorage.getItem(key)); if (v) return v; } catch (e) {}
    return memory[key] || null;
  }
  function write(key, value) {
    memory[key] = value;
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function mine() { var v = read("dadShelters"); return Array.isArray(v) ? v : []; }

  /* ---------- helpers ---------- */
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function dist(a, b, c, d) {
    var R = 6371000, r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
    return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
  }
  function fmt(m) { return m < 1000 ? Math.round(m) + " ม." : (m / 1000).toFixed(1) + " กม."; }
  function walk(m) { var s = m / 1.3; return s < 60 ? "เดิน ~" + Math.max(5, Math.round(s / 5) * 5) + " วิ" : "เดิน ~" + Math.round(s / 60) + " นาที"; }
  function inIsrael(p) { return p.lat > 29.4 && p.lat < 33.4 && p.lng > 34.2 && p.lng < 35.95; }
  function age() { return here ? Date.now() - here.t : 0; }
  function level() { return !here ? 0 : age() > EXPIRE ? 2 : age() > STALE ? 1 : 0; } // 0 fresh, 1 old, 2 too old to use
  function usable() { return !!here && inIsrael(here) && here.acc <= MAX_ERR && age() <= EXPIRE; }
  function ageText(ms) { var s = Math.round(ms / 1000); return s < 60 ? s + " วิ" : Math.round(s / 60) + " นาที"; }
  var POINTS = ["เหนือ", "ตะวันออกเฉียงเหนือ", "ตะวันออก", "ตะวันออกเฉียงใต้", "ใต้", "ตะวันตกเฉียงใต้", "ตะวันตก", "ตะวันตกเฉียงเหนือ"];
  function compass(deg) { return "ทิศ" + POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]; }
  function bearing(a, b, c, d) {
    var r = Math.PI / 180, dl = (d - b) * r;
    var y = Math.sin(dl) * Math.cos(c * r), x = Math.cos(a * r) * Math.sin(c * r) - Math.sin(a * r) * Math.cos(c * r) * Math.cos(dl);
    return (Math.atan2(y, x) / r + 360) % 360;
  }
  function fromRow(s) {
    var name = /^\d+$/.test(s[3]) ? "หมายเลข " + s[3] : s[3] || TYPES[s[2]];
    return { id: s[0] + "," + s[1], lat: s[0], lng: s[1], type: s[2], name: name, addr: [s[4], s[5]].filter(Boolean).join(", "), mine: false };
  }
  function fromMine(p) { return { id: "mine:" + p.label, lat: p.lat, lng: p.lng, type: -1, name: p.label, addr: "", mine: true }; }
  function typeName(t) { return t.mine ? "★ จุดที่บันทึกไว้" : TYPES[t.type]; }
  var toastTimer;
  function toast(text) {
    $("toast").textContent = text; $("toast").hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { $("toast").hidden = true; }, 4000);
  }

  function closest(lat, lng, count, skipRestricted) {
    var all = [];
    for (var i = 0; i < data.length; i++) {
      if (skipRestricted && data[i][2] === RESTRICTED) continue;
      all.push({ row: data[i], m: dist(lat, lng, data[i][0], data[i][1]) });
    }
    return all.sort(function (a, b) { return a.m - b.m; }).slice(0, count);
  }
  function nearestTarget() {
    var best = null, bestM = Infinity;
    mine().forEach(function (p) {
      var m = dist(here.lat, here.lng, p.lat, p.lng);
      if (m < bestM) { best = fromMine(p); bestM = m; }
    });
    if (bestM > MINE_MAX) { best = null; bestM = Infinity; }
    var pub = closest(here.lat, here.lng, 1, true)[0];
    if (pub && pub.m <= NEAR && pub.m < bestM) { best = fromRow(pub.row); bestM = pub.m; }
    return best;
  }
  function nearestMineDist() {
    if (!usable()) return null;
    var best = null;
    mine().forEach(function (p) { var m = dist(here.lat, here.lng, p.lat, p.lng); if (best === null || m < best) best = m; });
    return best;
  }

  /* ---------- map ---------- */
  var map = L.map("map", { zoomControl: false, preferCanvas: true }).setView([31.6, 34.95], 8);
  map.attributionControl.setPosition("bottomleft");
  var street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
  var satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imagery © Esri, Maxar, Earthstar Geographics" });
  street.addTo(map);
  var pins = L.layerGroup().addTo(map), routeLayer = L.layerGroup().addTo(map), meLayer = L.layerGroup().addTo(map);

  function pin(t, cls) {
    var marker = L.marker([t.lat, t.lng], { icon: L.divIcon({ className: "", html: '<div class="pin ' + cls + '">' + (t.mine ? "★" : "🛡") + "</div>", iconSize: [30, 30] }), title: t.name, zIndexOffset: cls === "sel" ? 1000 : 0 });
    marker.on("click", function () { choose(t); });
    return marker;
  }
  var dots = L.layerGroup();
  data.forEach(function (s) {
    L.circleMarker([s[0], s[1]], { radius: 3, weight: 0, fillOpacity: 0.8, fillColor: "#059669", interactive: false }).addTo(dots);
  });
  function drawPins() {
    pins.clearLayers();
    var zoom = map.getZoom(), view = map.getBounds().pad(0.2), shown = 0;
    if (zoom >= 14) {
      map.removeLayer(dots);
      for (var i = 0; i < data.length && shown < 300; i++) {
        var s = data[i];
        if (!view.contains([s[0], s[1]])) continue;
        shown++;
        pin(fromRow(s), s[2] === RESTRICTED ? "alt" : "").addTo(pins);
      }
    } else dots.addTo(map);
    mine().forEach(function (p) { pin(fromMine(p), "mine").addTo(pins); });
    if (target) pin(target, "sel").addTo(pins);
  }
  function drawMe() {
    meLayer.clearLayers();
    if (!here) return;
    L.circle([here.lat, here.lng], { radius: here.acc, weight: 1, color: "#2563eb", fillOpacity: 0.08, interactive: false }).addTo(meLayer);
    L.marker([here.lat, here.lng], { icon: L.divIcon({ className: "", html: '<div class="me' + (level() ? " stale" : "") + '"></div>', iconSize: [22, 22] }), interactive: false, zIndexOffset: 2000 }).addTo(meLayer);
  }
  /* ---------- places: consulate / airports / hospitals / licensing ---------- */
  var places = window.PLACES || [], placesLayer = L.layerGroup(), currentPlaceCat = "airport";
  var PLACE_CATS = {
    consulate: { icon: "🇹🇭" },
    airport: { icon: "✈️" },
    hospital: { icon: "🏥" },
    license: { icon: "🚗" }
  };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function placeQuery(p) { return encodeURIComponent(p.name + " " + p.addr + " " + p.city); }
  function placePopup(p) {
    var phone = (p.phone || "").replace(/[^\d+]/g, "");
    return '<div class="popup"><b>' + esc(p.name) + "</b>" +
      (p.en ? '<div class="soft" style="margin-bottom:4px">' + esc(p.en) + "</div>" : "") +
      '<div class="addr">' + esc(p.addr) + "</div>" +
      (p.hours ? "<div>" + esc(p.hours) + "</div>" : "") +
      (p.phone ? '<div><a href="tel:' + phone + '">' + esc(p.phone) + "</a></div>" : "") +
      (p.emergency ? '<div>ฉุกเฉิน: <a href="tel:' + String(p.emergency).replace(/[^0-9+]/g, "") + '">' + esc(p.emergency) + "</a></div>" : "") +
      '<a href="https://www.google.com/maps/search/?api=1&query=' + placeQuery(p) + '" target="_blank" rel="noopener">Google Maps</a>' +
      '<a href="https://waze.com/ul?q=' + placeQuery(p) + '&navigate=yes" target="_blank" rel="noopener">Waze</a>' +
      (p.src ? '<div class="soft" style="margin-top:6px;font-size:11px">ที่มา: ' + esc(p.src) + "</div>" : "") +
      "</div>";
  }
  function placeIcon(cat) {
    return L.divIcon({
      className: "",
      html: '<div class="poi ' + cat + '">' + PLACE_CATS[cat].icon + "</div>",
      iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -16]
    });
  }
  function placeRows(cat) {
    var list = places.filter(function (p) { return p.cat === cat; }).map(function (p) {
      return { p: p, m: usable() ? dist(here.lat, here.lng, p.lat, p.lng) : null };
    });
    if (usable()) list.sort(function (a, b) { return a.m - b.m; });
    return list;
  }
  function drawPlaceList(cat) {
    var box = $("placeList");
    if (!box) return;
    box.textContent = "";
    placeRows(cat).forEach(function (x) {
      var p = x.p, row = el("div", "box item"), left = el("div"), right = el("div");
      left.appendChild(el("b", null, p.name));
      if (p.en) left.appendChild(el("div", "soft", p.en));
      left.appendChild(el("div", "soft", p.addr));
      if (p.hours) left.appendChild(el("div", "soft", p.hours));
      if (x.m != null) { right.appendChild(el("div", null, fmt(x.m))); right.appendChild(el("div", "soft", "เส้นตรง")); }
      var go = el("button", "blue", "แผนที่");
      go.onclick = function () { showOnePlace(p); };
      right.appendChild(go);
      row.appendChild(left); row.appendChild(right);
      box.appendChild(row);
    });
    if (!placeRows(cat).length) box.appendChild(el("div", "box soft", "ไม่พบข้อมูลในหมวดนี้"));
  }
  function showPlaces(cat, keepView) {
    if (!PLACE_CATS[cat]) return;
    if (cat !== "consulate") currentPlaceCat = cat;
    placesLayer.clearLayers();
    var pts = [];
    places.filter(function (p) { return p.cat === cat; }).forEach(function (p) {
      var marker = L.marker([p.lat, p.lng], { icon: placeIcon(cat), title: p.name, zIndexOffset: 500 });
      marker.bindPopup(placePopup(p), { maxWidth: 260 });
      marker._place = p;
      marker.addTo(placesLayer);
      pts.push([p.lat, p.lng]);
    });
    if (!map.hasLayer(placesLayer)) placesLayer.addTo(map);
    Array.prototype.forEach.call(document.querySelectorAll("[data-place]"), function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-place") === cat));
    });
    if (!keepView) {
      follow = false; // the user asked to look elsewhere: do not pull the map back on the next GPS fix
      if (pts.length === 1) {
        map.setView(pts[0], 15);
        placesLayer.eachLayer(function (m) { m.openPopup(); });
      }
      else if (pts.length > 1) map.fitBounds(pts, { padding: [40, 60], maxZoom: 12 });
    }
    drawPlaceList(cat);
  }
  function showOnePlace(p) {
    showPlaces(p.cat, true);
    follow = false;
    map.setView([p.lat, p.lng], 16);
    placesLayer.eachLayer(function (m) {
      if (m._place === p) m.openPopup();
    });
    drawer(false);
  }
  function hidePlaces() {
    if (map.hasLayer(placesLayer)) map.removeLayer(placesLayer);
  }
  // keep the user in the part of the map that the header and card do not cover
  function centreOn(lat, lng, zoom) {
    var point = map.project([lat, lng], zoom).add([0, ($("card").offsetHeight - 120) / 2]);
    map.setView(map.unproject(point, zoom), zoom);
  }
  map.on("moveend", drawPins);
  map.on("dragstart", function () { follow = false; });

  function setLayer(sat) {
    map.removeLayer(sat ? street : satellite);
    (sat ? satellite : street).addTo(map);
    $("layerStreet").setAttribute("aria-pressed", String(!sat));
    $("layerSat").setAttribute("aria-pressed", String(sat));
  }

  /* ---------- bottom card ---------- */
  function badges(list) {
    $("cBadges").textContent = "";
    list.forEach(function (b) { $("cBadges").appendChild(el("span", "badge" + (b[1] ? " g" : ""), b[0])); });
  }
  function warn(text) { $("cWarn").textContent = text || ""; $("cWarn").hidden = !text; }

  function drawCard() {
    var ready = usable();
    var noWatch = watch === null && !here;
    $("cEnable").hidden = !noWatch;
    $("cDistBox").hidden = !(ready && target);
    $("cNav").hidden = !target;
    $("cRoute").hidden = !(ready && target);
    $("cAddr").textContent = target ? target.addr : "";
    var message = "";
    if (here && !inIsrael(here)) message = "ตำแหน่งอยู่นอกอิสราเอล ถ้าพ่ออยู่ในอิสราเอล แปลว่า GPS ถูกรบกวน ให้ไปที่หลบภัยที่รู้จัก";
    else if (here && here.acc > MAX_ERR) message = "ตำแหน่งไม่แม่น (คลาดเคลื่อน " + fmt(here.acc) + ") ใช้คำนวณไม่ได้ เปิด \"ตำแหน่งที่แน่นอน\" ในการตั้งค่า";
    else if (here && age() > EXPIRE) message = "ไม่ได้ตำแหน่งใหม่มา " + ageText(age()) + " ระยะที่เคยแสดงใช้ไม่ได้แล้ว กดป้าย GPS ด้านบนเพื่อหาใหม่ ถ้าไซเรนดัง ไปที่หลบภัยที่รู้จักก่อน";
    else if (!here && geoProblem) message = geoProblem;

    if (target) {
      badges([[picked ? "ที่เลือกไว้" : "ใกล้สุดในข้อมูล (วัดเส้นตรง)", true], [typeName(target), false]]);
      $("cName").textContent = target.name;
      $("cName").className = target.mine ? "" : "he";
      if (ready) {
        var straight = dist(here.lat, here.lng, target.lat, target.lng);
        var metres = route ? Math.max(route.distance, straight) : straight;
        var old = level() === 1;
        $("cDistBox").classList.toggle("old", old);
        $("cDist").textContent = fmt(metres);
        $("cWalk").textContent = walk(metres) + (route ? " ตามถนน" : " เส้นตรง");
        $("cDir").textContent = "ไป" + compass(bearing(here.lat, here.lng, target.lat, target.lng));
        if (!message) message = old ? "ตำแหน่งเก่า (อายุ " + ageText(age()) + ") ระยะอาจไม่ตรง กำลังหาใหม่ ถ้าไซเรนดัง ไปที่ที่รู้จักก่อน"
          : (metres > 100 ? "ค่อนข้างไกล " : "") + "ถ้าไซเรนดังอยู่ ไปเฉพาะที่ที่ถึงทันเวลาเท่านั้น";
      }
      $("gmaps").href = "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=" + target.lat + "," + target.lng;
      $("waze").href = "https://waze.com/ul?ll=" + target.lat + "," + target.lng + "&navigate=yes";
      var offline = navigator.onLine === false;
      $("gmaps").classList.toggle("disabled", offline);
      $("waze").classList.toggle("disabled", offline);
    } else {
      $("cName").className = "";
      if (ready) {
        badges([["ไม่พบในข้อมูล", false]]);
        $("cName").textContent = "ไม่มีข้อมูลที่หลบภัยภายใน 1 กม.";
        var saved = nearestMineDist();
        message = "อย่าออกไปหาตอนไซเรนดัง ทำตามคู่มือในเมนู ☰ และถามนายจ้างว่าที่หลบภัยอยู่ไหน" + (saved != null ? " (จุดที่บันทึกไว้ใกล้สุดห่าง " + fmt(saved) + " ไกลเกินเดินไป)" : "");
      } else {
        badges([]);
        $("cName").textContent = noWatch ? "เปิดตำแหน่งเพื่อหาที่หลบภัยใกล้พ่อ" : here ? "ยังคำนวณไม่ได้" : "กำลังหาตำแหน่ง...";
      }
    }
    warn(message);
    drawGpsPill();
    syncCardH();
  }
  function drawGpsPill() {
    var title = "รอสัญญาณ GPS", sub = "แตะเพื่อเปิดตำแหน่ง", colour = "#fbbf24";
    if (here) {
      var good = usable(), lv = level();
      title = !good ? "GPS ใช้ไม่ได้" : lv === 1 ? "ตำแหน่งเก่า" : "GPS ใช้งานได้";
      sub = lv ? "ตำแหน่งอายุ " + ageText(age()) : "คลาดเคลื่อน ~" + fmt(here.acc);
      colour = !good ? "#ef4444" : lv === 1 ? "#fbbf24" : "#10b981";
    } else if (watch !== null) sub = "กำลังค้นหา...";
    $("gpsTitle").textContent = title; $("gpsSub").textContent = sub; $("gpsDot").style.background = colour;
  }

  /* ---------- walking route ---------- */
  var MOVES = { left: "เลี้ยวซ้าย", right: "เลี้ยวขวา", "slight left": "เบี่ยงซ้าย", "slight right": "เบี่ยงขวา", "sharp left": "เลี้ยวซ้ายหักศอก", "sharp right": "เลี้ยวขวาหักศอก", straight: "ตรงไป", uturn: "กลับหลังหัน" };
  function stepText(step) {
    var m = step.maneuver || {};
    var road = step.name ? " (" + step.name + ")" : "";
    var far = step.distance ? " " + fmt(step.distance) : "";
    if (m.type === "arrive") return "ถึงจุดหมาย";
    if (m.type === "depart") return "เริ่มเดิน" + (typeof m.bearing_after === "number" ? "ไป" + compass(m.bearing_after) : "") + road + far;
    return (MOVES[m.modifier] || "เดินต่อ") + road + far;
  }
  function straightLine(note) {
    routeLayer.clearLayers();
    if (!usable() || !target) return;
    L.polyline([[here.lat, here.lng], [target.lat, target.lng]], { color: "#2563eb", weight: 5, dashArray: "6 10" }).addTo(routeLayer);
    $("routeText").textContent = note;
  }
  function clearRoute() {
    route = null; routeSeq++;
    routeLayer.clearLayers();
    $("steps").textContent = ""; $("steps").hidden = true; $("stepsBtn").hidden = true;
  }
  function requestRoute() {
    clearRoute(); routeFailedAt = 0;
    if (!usable() || !target) return;
    if (dist(here.lat, here.lng, target.lat, target.lng) > 3000) { straightLine("ไกลเกินจะเดิน: เส้นประคือแนวตรง"); return; }
    if (navigator.onLine === false) { straightLine("ไม่มีเน็ต: เส้นประคือแนวตรง ไม่ใช่ถนน"); drawCard(); return; }
    straightLine("กำลังหาเส้นทางเดิน... (เส้นประคือแนวตรง)");
    var seq = routeSeq, from = { lat: here.lat, lng: here.lng }, to = target;
    var wait = Math.max(0, 1100 - (Date.now() - lastRequest)); // router allows one request per second
    setTimeout(function () {
      if (seq !== routeSeq) return;
      lastRequest = Date.now();
      var abort = window.AbortController ? new AbortController() : null;
      var settled = false, timer;
      function fail() {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (seq !== routeSeq) return;
        routeFailedAt = Date.now();
        straightLine("หาเส้นทางไม่ได้: เส้นประคือแนวตรง ไม่ใช่ถนน");
      }
      function ok(json) {
        if (settled) return;
        var found, line, steps;
        try {
          found = json.routes[0];
          line = found.geometry.coordinates.map(function (c) { return [c[1], c[0]]; });
          steps = found.legs[0].steps.map(stepText);
        } catch (e) { return fail(); }
        settled = true; clearTimeout(timer);
        if (seq !== routeSeq) return;
        route = { distance: found.distance, from: from };
        routeLayer.clearLayers();
        L.polyline(line, { color: "#fff", weight: 9 }).addTo(routeLayer);
        L.polyline(line, { color: "#2563eb", weight: 5 }).addTo(routeLayer);
        steps.forEach(function (s) { $("steps").appendChild(el("li", null, s)); });
        $("stepsBtn").hidden = !steps.length;
        $("routeText").textContent = steps[0] || "เดินตามเส้นสีน้ำเงิน";
        drawCard();
      }
      timer = setTimeout(function () { if (abort) abort.abort(); fail(); }, 8000);
      fetch(ROUTER + from.lng + "," + from.lat + ";" + to.lng + "," + to.lat + "?overview=full&geometries=geojson&steps=true", abort ? { signal: abort.signal } : undefined)
        .then(function (r) { if (!r.ok) throw new Error("route " + r.status); return r.json(); })
        .then(ok)
        .catch(fail);
    }, wait);
  }

  /* ---------- state changes ---------- */
  var routedFor = "";
  function update(force) {
    var next = picked || (usable() ? nearestTarget() : null);
    var changed = (next && next.id) !== (target && target.id);
    target = next;
    var key = usable() && target ? target.id : "";
    var moved = route && here && dist(route.from.lat, route.from.lng, here.lat, here.lng) > 30;
    var retry = !route && key && key === routedFor && routeFailedAt && Date.now() - routeFailedAt > 15000;
    if (force || key !== routedFor || moved || retry) { routedFor = key; requestRoute(); }
    else if (!route && key) straightLine($("routeText").textContent);
    drawCard();
    if (changed || force) drawPins();
  }
  // show both the user and the shelter, clear of the header and the bottom card
  function frame(t) {
    map.fitBounds([[here.lat, here.lng], [t.lat, t.lng]], { paddingTopLeft: [40, 130], paddingBottomRight: [60, $("card").offsetHeight + 40], maxZoom: 17 });
  }
  // is the point inside the part of the screen that the header and the bottom card do not cover?
  function shown(p) {
    var pt = map.latLngToContainerPoint([p.lat, p.lng]), size = map.getSize();
    return pt.x > 15 && pt.x < size.x - 15 && pt.y > 125 && pt.y < size.y - $("card").offsetHeight - 15;
  }
  function choose(t) {
    picked = t; follow = false;
    update(true);
    if (usable()) frame(t);
    else map.setView([t.lat, t.lng], 16);
  }

  /* ---------- GPS ---------- */
  function geoError(e) {
    return e && e.code === 1 ? "ยังไม่ได้อนุญาตให้ใช้ตำแหน่ง ให้เปิดสิทธิ์ Location ในการตั้งค่าเบราว์เซอร์ แล้วกดใหม่"
      : "หาตำแหน่งไม่ได้ ให้เปิด GPS แล้วกดใหม่ ถ้าไซเรนดังอยู่ ให้หลบก่อน";
  }
  function stopWatch() { if (watch !== null) { navigator.geolocation.clearWatch(watch); watch = null; } }
  function onPosition(p) {
    var now = Date.now();
    var n = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: now };
    geoProblem = "";
    $("modal").hidden = true;
    // ignore jitter so the card does not jump under the finger, but note that the position is fresh
    if (here && dist(here.lat, here.lng, n.lat, n.lng) < 8 && Math.abs(here.acc - n.acc) < 30 && (n.acc <= MAX_ERR) === (here.acc <= MAX_ERR)) {
      var was = level();
      here.t = now; lastLevel = 0;
      if (was) { drawMe(); update(false); }
      return;
    }
    here = n; lastLevel = 0; drawMe(); update(false);
    if ($("drawer").classList.contains("open")) { drawList(); drawMine(); }
    if (follow && !picked && inIsrael(here)) {
      var key = usable() && target ? target.id : "";
      if (key && key !== framedFor) { framedFor = key; centred = true; frame(target); }
      else if (key) { if (!shown(here) || !shown(target)) frame(target); }   // keep both the user and the shelter in view
      else { centreOn(here.lat, here.lng, centred ? map.getZoom() : 17); centred = true; }
    }
  }
  function startGps() {
    if (!navigator.geolocation) { toast("เครื่องนี้หาตำแหน่งไม่ได้"); return; }
    stopWatch();
    follow = true; centred = false; framedFor = ""; geoProblem = "";
    clearRoute(); routedFor = "";
    watchPosition();
    update(false);
  }
  function watchPosition() {
    watch = navigator.geolocation.watchPosition(onPosition, function (e) {
      if (!here) {
        if (e.code !== 3) stopWatch();
        geoProblem = geoError(e);
        $("modalText").textContent = geoProblem;
        toast(geoProblem); update(false);
      } else if (e.code !== 3) toast("หาตำแหน่งใหม่ไม่ได้ ระยะที่แสดงอาจเก่าแล้ว");
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 });
  }
  // The last position is kept while the page is in the background (switching to the alert app and back must not
  // blank the card), but its age is shown, it is greyed out when old, and it expires after EXPIRE.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      if (watch !== null) { resumeLater = true; stopWatch(); }
    } else {
      if (resumeLater) { resumeLater = false; watchPosition(); }
      lastLevel = -1; tick();
    }
  });
  // a stationary phone may report nothing for a while: ask once for a fresh fix before calling the position old
  function pollOnce() {
    if (!navigator.geolocation || polling || Date.now() - lastPoll < 15000) return;
    polling = true; lastPoll = Date.now();
    navigator.geolocation.getCurrentPosition(function (p) { polling = false; onPosition(p); }, function () { polling = false; }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  }
  function tick() {
    if (document.hidden) return;
    if (routeFailedAt) update(false);
    if (!here) return;
    var lv = level();
    if (lv !== lastLevel) { lastLevel = lv; drawMe(); update(false); }
    else if (lv) drawCard();
    if (lv) pollOnce();
  }
  setInterval(tick, 3000);
  window.addEventListener("online", function () { update(true); });
  window.addEventListener("offline", function () { update(true); });

  /* ---------- drawer: list ---------- */
  function item(t, metres) {
    var box = el("div", "box item"), left = el("div"), right = el("div");
    left.appendChild(el("div", "soft", typeName(t)));
    left.appendChild(el("b", t.mine ? "" : "he", t.name));
    if (t.addr) left.appendChild(el("div", "soft he", t.addr));
    if (metres != null) right.appendChild(el("div", null, fmt(metres)));
    var go = el("button", "blue", "ดูทาง");
    go.onclick = function () { drawer(false); choose(t); };
    right.appendChild(go);
    box.appendChild(left); box.appendChild(right);
    return box;
  }
  function drawList() {
    var box = $("list"), q = $("search").value.trim().toLowerCase(), city = CITIES[$("city").value];
    box.textContent = "";
    var centre = city ? { lat: city[1], lng: city[2] } : usable() ? here : null;
    if (!centre && !q) { box.appendChild(el("div", "box soft", "เปิดตำแหน่ง หรือเลือกเมือง หรือพิมพ์ชื่อถนน")); return; }
    var rows = data.map(function (s) { return { s: s, m: centre ? dist(centre.lat, centre.lng, s[0], s[1]) : 0 }; })
      .filter(function (x) {
        if (city && x.m > 6000) return false;
        return !q || (x.s[3] + " " + x.s[4] + " " + x.s[5]).toLowerCase().indexOf(q) >= 0;
      })
      .sort(function (a, b) { return a.m - b.m; }).slice(0, 20);
    if (!rows.length) box.appendChild(el("div", "box soft", "ไม่พบในข้อมูล"));
    rows.forEach(function (x) {
      var t = fromRow(x.s);
      box.appendChild(item(t, usable() ? dist(here.lat, here.lng, t.lat, t.lng) : null));
    });
  }

  /* ---------- drawer: own points ---------- */
  function drawMine() {
    var box = $("mine"); box.textContent = "";
    mine().forEach(function (p) {
      var row = item(fromMine(p), usable() ? dist(here.lat, here.lng, p.lat, p.lng) : null);
      var del = el("button", "", "ลบ");
      del.onclick = function () {
        if (!confirm("ลบ " + p.label + "?")) return;
        write("dadShelters", mine().filter(function (q) { return q.label !== p.label; }));
        if (picked && picked.id === "mine:" + p.label) picked = null;
        drawMine(); update(true);
      };
      row.lastChild.appendChild(del);
      box.appendChild(row);
    });
  }
  function fillGps() {
    if (!navigator.geolocation) { toast("เครื่องนี้หาตำแหน่งไม่ได้"); return; }
    toast("กำลังหาตำแหน่ง...");
    var wasWatching = watch !== null;
    stopWatch(); // so the reading below is fresh
    function resume() { if (wasWatching) watchPosition(); }
    navigator.geolocation.getCurrentPosition(function (p) {
      onPosition(p);
      resume();
      var c = p.coords;
      if (!inIsrael({ lat: c.latitude, lng: c.longitude })) return toast("ตำแหน่งอยู่นอกอิสราเอล ใช้ไม่ได้");
      if (c.accuracy > 50) return toast("ตำแหน่งยังไม่แม่นพอ ยืนที่โล่งหน้าประตู แล้วกดใหม่");
      $("newLat").value = c.latitude.toFixed(6); $("newLng").value = c.longitude.toFixed(6);
      toast("ใส่พิกัดแล้ว กดบันทึกได้");
    }, function (e) { resume(); toast(geoError(e)); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  }
  $("addForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var p = { label: $("newName").value.trim(), lat: Number($("newLat").value), lng: Number($("newLng").value) };
    if (!p.label) return toast("ใส่ชื่อก่อน");
    if (!inIsrael(p)) return toast("พิกัดนี้อยู่นอกอิสราเอล");
    var list = mine();
    if (list.some(function (q) { return q.label === p.label; }) && !confirm("มีชื่อ " + p.label + " แล้ว จะแทนที่ไหม")) return;
    list = list.filter(function (q) { return q.label !== p.label; });
    list.push(p);
    var ok = write("dadShelters", list);
    e.target.reset(); drawMine(); update(true);
    toast(ok ? "บันทึกแล้ว: " + p.label : "เบราว์เซอร์เก็บข้อมูลไม่ได้ ปิดแล้วจะหาย");
  });

  /* ---------- go-bag ---------- */
  function drawBag() {
    var done = read("dadBag") || {}, n = 0;
    $("bag").textContent = "";
    BAG.forEach(function (text, i) {
      var label = el("label", "check"), box = el("input");
      box.type = "checkbox"; box.checked = !!done[i];
      if (box.checked) n++;
      box.onchange = function () { done[i] = box.checked; write("dadBag", done); drawBag(); };
      label.appendChild(box); label.appendChild(el("span", null, text));
      $("bag").appendChild(label);
    });
    var pct = Math.round(n / BAG.length * 100);
    $("bagPct").textContent = pct + "%"; $("bar").style.width = pct + "%";
  }

  /* ---------- drill ---------- */
  var audio = null, drillTimer = null;
  function beep() {
    if (!audio) return;
    var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.frequency.setValueAtTime(540, t); o.frequency.linearRampToValueAtTime(880, t + 0.45);
    g.gain.setValueAtTime(0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(audio.destination); o.start(); o.stop(t + 0.5);
  }
  function stopDrill() { clearInterval(drillTimer); drillTimer = null; $("drill").hidden = true; }
  function startDrill() {
    stopDrill(); drawer(false);
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) { audio = audio || new Ctx(); audio.resume(); }
    var end = Date.now() + Number($("seconds").value) * 1000;
    $("drill").hidden = false;
    $("drillText").textContent = "เข้าที่หลบภัยให้ทันเวลา";
    function tick() {
      var left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      $("count").textContent = left;
      if (left) beep();
      else { clearInterval(drillTimer); $("drillText").textContent = "หมดเวลา"; }
    }
    drillTimer = setInterval(tick, 1000); tick();
    picked = null; follow = true; update(true);
  }

  /* ---------- wiring ---------- */
  function drawer(open) {
    $("drawer").classList.toggle("open", open); $("backdrop").hidden = !open;
    if (open) { drawList(); drawMine(); }
  }
  $("menuBtn").onclick = function () { drawer(true); };
  $("closeDrawer").onclick = $("backdrop").onclick = function () { drawer(false); };
  Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (b) {
    b.onclick = function () {
      var name = b.getAttribute("data-tab");
      Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (o) {
        o.setAttribute("aria-selected", String(o === b));
        $("tab-" + o.getAttribute("data-tab")).hidden = o !== b;
      });
      if (name === "places") showPlaces(currentPlaceCat);
      else if (name === "consulate") showPlaces("consulate");
      else hidePlaces();
    };
  });
  $("layerStreet").onclick = function () { setLayer(false); };
  $("layerSat").onclick = function () { setLayer(true); };
  Array.prototype.forEach.call(document.querySelectorAll("[data-place]"), function (b) {
    b.onclick = function () { showPlaces(b.getAttribute("data-place")); };
  });
  $("showConsulate").onclick = function () { showPlaces("consulate"); drawer(false); };
  $("zoomIn").onclick = function () { map.zoomIn(); };
  $("zoomOut").onclick = function () { map.zoomOut(); };
  $("gpsPill").onclick = $("cEnable").onclick = $("modalGps").onclick = function () { $("modal").hidden = true; startGps(); };
  $("modalSkip").onclick = function () { $("modal").hidden = true; };
  $("recenter").onclick = function () {
    if (!here) return startGps();
    follow = true; centreOn(here.lat, here.lng, 17);
  };
  $("nearestBtn").onclick = function () {
    picked = null;
    if (!here) return startGps();
    update(true);
    if (target) { choose(target); picked = null; drawCard(); }
  };
  $("reroute").onclick = function () { update(true); };
  $("stepsBtn").onclick = function () { $("steps").hidden = !$("steps").hidden; };
  $("search").oninput = drawList;
  $("city").onchange = function () {
    drawList();
    var c = CITIES[$("city").value];
    if (c) { follow = false; map.setView([c[1], c[2]], 14); }
  };
  $("fillGps").onclick = fillGps;
  $("drillStart").onclick = startDrill;
  $("drillStop").onclick = stopDrill;

  $("city").appendChild(new Option("ใกล้ฉัน", ""));
  CITIES.forEach(function (c, i) { $("city").appendChild(new Option(c[0], i)); });
  $("dataCount").textContent = "มีข้อมูล " + data.length.toLocaleString("th-TH") + " จุด";
  // วันที่ข้อมูลมาจาก data.js (สคริปต์ที่อัปเดตข้อมูลอัตโนมัติเขียนให้) ถ้าไม่มีหรือรูปแบบผิดจะคงข้อความเดิมใน index.html
  (function () {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((window.SHELTERS_INFO && window.SHELTERS_INFO.built) || "");
    var mo = m && +m[2], el = $("dataDate");
    if (!m || !el || mo < 1 || mo > 12 || +m[3] < 1 || +m[3] > 31) return;
    el.textContent = +m[3] + " " + ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."][mo - 1] + " " + (+m[1] + 543);
  })();
  if (/ Line\//i.test(navigator.userAgent)) $("modalText").textContent = "กำลังเปิดในแอป LINE ให้กดเมนู แล้วเลือก \"เปิดในเบราว์เซอร์\"";
  function syncCardH() { document.documentElement.style.setProperty("--card-h", $("card").offsetHeight + "px"); }
  if (window.ResizeObserver) new ResizeObserver(syncCardH).observe($("card"));
  else window.addEventListener("resize", syncCardH);
  drawBag(); drawCard(); drawPins();
  if (navigator.permissions && navigator.geolocation) {
    navigator.permissions.query({ name: "geolocation" }).then(function (state) {
      if (state.state === "granted" && watch === null) { $("modal").hidden = true; startGps(); }
    }).catch(function () {});
  }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
    navigator.serviceWorker.ready.then(function () { $("offlineReady").hidden = false; });
  }
})();
