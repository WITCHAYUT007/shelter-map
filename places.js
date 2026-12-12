// ข้อมูลสถานที่ — ตรวจกับแหล่งทางการแล้วเฉพาะสถานทูตไทย (ที่อยู่ เบอร์ เวลาทำการ) ส่วนสนามบิน โรงพยาบาล
// และสำนักงานใบขับขี่ยังไม่ได้ตรวจทีละแห่ง (ที่มาด้านล่างเป็นที่ที่ผู้ทำไฟล์ระบุไว้)
// แหล่งข้อมูล:
// - สถานเอกอัครราชทูตไทย ณ กรุงเทลอาวีฟ: https://telaviv.thaiembassy.org (ที่อยู่/เบอร์โทร/เวลา)
// - สนามบิน: Israel Airports Authority / Wikipedia (Ben Gurion, Ramon, Haifa)
// - โรงพยาบาล: โรงพยาบาลรัฐ/เอกชนขนาดใหญ่ที่มีห้องฉุกเฉิน (พิกัดตรงกับ OSM)
// - สำนักงานใบขับขี่: หน้าสาขาทางการ gov.il (ยังไม่ได้ตรวจซ้ำ)
//   Jerusalem: HaSdna 19, Kduri Bldg · Tel Aviv/Center: HaSadan 8, Gav Yam Bldg ชั้น 2
//   Haifa/North: I Way, HaHistadrut 271 · Beersheba/South: HaManof 5
//   ต้องจองคิวล่วงหน้าที่ GoVisit ทุกสาขา (เบอร์ *5678 ที่เคยมีในไฟล์เดิมตรวจไม่ได้ จึงเอาออก)
// หมายเหตุ: พิกัดเป็นจุดอ้างอิง ควรตรวจเส้นทาง/เวลาเปิดก่อนเดินทาง
window.PLACES = [
  // ---------- กงสุล / สถานทูต ----------
  {
    cat: "consulate",
    name: "สถานเอกอัครราชทูตไทย ณ กรุงเทลอาวีฟ",
    en: "Royal Thai Embassy, Tel Aviv",
    addr: "Ackerstein Tower A ชั้น 11, 11 Hamenofim St, Herzliya Pituach 4672562",
    city: "เฮิร์ซลิยา",
    lat: 32.1605890,
    lng: 34.8077301,
    phone: "+972 9-9594362",
    phone2: "+972 9-9548412",
    emergency: "054-636-8150",
    hours: "จ.-พฤ. 09:00-12:00 และ 13:00-17:00 · ศ. 09:00-13:30",
    src: "telaviv.thaiembassy.org · เบอร์ฉุกเฉินจากข่าว PPTV 4 มี.ค. 2569"
  },

  // ---------- สนามบิน ----------
  {
    cat: "airport",
    name: "ท่าอากาศยานนานาชาติเบน กูเรียน (TLV)",
    en: "Ben Gurion Airport",
    addr: "Lod 7015001",
    city: "ลอด",
    lat: 32.0027142,
    lng: 34.8809193,
    src: "iaa.gov.il"
  },
  {
    cat: "airport",
    name: "ท่าอากาศยานรามอน (ETM)",
    en: "Ramon Airport",
    addr: "หุบเขาทิมนา ใกล้เอลัต",
    city: "เอลัต",
    lat: 29.7236944,
    lng: 35.0114167,
    src: "iaa.gov.il"
  },
  {
    cat: "airport",
    name: "ท่าอากาศยานไฮฟา (HFA)",
    en: "Haifa Airport (Uri Michaeli)",
    addr: "Haifa 3688518",
    city: "ไฮฟา",
    lat: 32.8105658,
    lng: 35.0430826,
    src: "iaa.gov.il"
  },

  // ---------- โรงพยาบาล ----------
  { cat: "hospital", name: "โรงพยาบาลอิชิลอฟ (ซูรัสกี)", en: "Tel Aviv Sourasky (Ichilov)", city: "เทลอาวีฟ", addr: "Weizmann 6, Tel Aviv", lat: 32.0803810, lng: 34.7901550 },
  { cat: "hospital", name: "โรงพยาบาลชีบา", en: "Sheba Medical Center", city: "รามัตกัน", addr: "Tel HaShomer, Ramat Gan", lat: 32.0471842, lng: 34.8452013 },
  { cat: "hospital", name: "โรงพยาบาลฮาดัสซา ไอน์ เคเรม", en: "Hadassah Ein Kerem", city: "เยรูซาเลม", addr: "Ein Kerem, Jerusalem", lat: 31.7649565, lng: 35.1500168 },
  { cat: "hospital", name: "โรงพยาบาลชาอาเร เซเดก", en: "Shaare Zedek Medical Center", city: "เยรูซาเลม", addr: "Shmuel Bait 12, Jerusalem", lat: 31.7730357, lng: 35.1855969 },
  { cat: "hospital", name: "โรงพยาบาลรามบัม", en: "Rambam Health Care Campus", city: "ไฮฟา", addr: "HaAliya HaShniya 8, Haifa", lat: 32.8332159, lng: 34.9857263 },
  { cat: "hospital", name: "โรงพยาบาลโซโรกา", en: "Soroka Medical Center", city: "เบียร์เชวา", addr: "Rager 151, Beersheba", lat: 31.2582113, lng: 34.8009331 },
  { cat: "hospital", name: "โรงพยาบาลบีลินสัน", en: "Beilinson (Rabin Medical Center)", city: "เพทาห์ติกวา", addr: "Jabotinsky 39, Petah Tikva", lat: 32.0886888, lng: 34.8671956 },
  { cat: "hospital", name: "โรงพยาบาลโวลฟ์สัน", en: "Wolfson Medical Center", city: "โฮลอน", addr: "Halochamim 62, Holon", lat: 32.0349474, lng: 34.7625072 },
  { cat: "hospital", name: "โรงพยาบาลคัพลาน", en: "Kaplan Medical Center", city: "เรโฮวอต", addr: "Pasternak 1, Rehovot", lat: 31.8721337, lng: 34.8164782 },
  { cat: "hospital", name: "โรงพยาบาลชามีร์ (อัสซาฟ ฮาโรเฟ)", en: "Shamir (Assaf Harofeh)", city: "เบียร์ ยาอาคอฟ", addr: "Zerifin, Be'er Ya'akov", lat: 31.9664081, lng: 34.8391184 },
  { cat: "hospital", name: "โรงพยาบาลบาร์ซิไล", en: "Barzilai Medical Center", city: "อัชเคลอน", addr: "HaHistadrut, Ashkelon", lat: 31.6620786, lng: 34.5593019 },
  { cat: "hospital", name: "โรงพยาบาลกาลิล", en: "Galilee Medical Center", city: "นาฮารียา", addr: "HaNasi Ben Tzvi, Nahariya", lat: 33.0100224, lng: 35.1169063 },
  { cat: "hospital", name: "โรงพยาบาลซีฟ", en: "Ziv Medical Center", city: "ซาฟัด", addr: "Derech HaRambam, Safed", lat: 32.9540333, lng: 35.4925033 },
  { cat: "hospital", name: "โรงพยาบาลฮิลเลล ยาฟเฟ", en: "Hillel Yaffe Medical Center", city: "ฮาเดรา", addr: "Metzada, Hadera", lat: 32.4516380, lng: 34.8961587 },
  { cat: "hospital", name: "โรงพยาบาลโปริยา", en: "Poriya Medical Center", city: "ทิเบเรียส", addr: "Poriya, Tiberias", lat: 32.7522507, lng: 35.5405547 },
  { cat: "hospital", name: "โรงพยาบาลเมอีร์", en: "Meir Medical Center", city: "คฟาร์ ซาบา", addr: "Tschernichovsky, Kfar Saba", lat: 32.1818958, lng: 34.8960817 },
  { cat: "hospital", name: "โรงพยาบาลลาเนียโด", en: "Laniado Hospital", city: "เนทันยา", addr: "Kiryat Sanz, Netanya", lat: 32.3453304, lng: 34.8566419 },
  { cat: "hospital", name: "โรงพยาบาลบเนย์ ซิออน", en: "Bnai Zion Medical Center", city: "ไฮฟา", addr: "Golomb 47, Haifa", lat: 32.8060716, lng: 34.9924136 },
  { cat: "hospital", name: "โรงพยาบาลเอเมก", en: "Emek Medical Center", city: "อาฟูลา", addr: "Yitzhak Rabin Blvd, Afula", lat: 32.6221442, lng: 35.3178276 },
  { cat: "hospital", name: "โรงพยาบาลอัสซูตา อัชดอด", en: "Assuta Ashdod", city: "อัชดอด", addr: "HaRefuah 7, Ashdod", lat: 31.7797674, lng: 34.6569927 },

  // ---------- สำนักงานใบขับขี่ (4 เขต) ----------
  {
    cat: "license",
    name: "สำนักงานใบขับขี่ เขตเยรูซาเลม",
    en: "Licensing Office — Jerusalem District",
    addr: "HaSdna 19, Kduri Building, Talpiot, Jerusalem",
    city: "เยรูซาเลม",
    lat: 31.7487422,
    lng: 35.2105793,
    hours: "อา.-พฤ. 08:00-13:00 · พ. 15:30-17:30",
    src: "gov.il (ยังไม่ได้ตรวจซ้ำ ตรวจเวลากับ GoVisit ก่อนไป)"
  },
  {
    cat: "license",
    name: "สำนักงานใบขับขี่ เขตเทลอาวีฟ/กลาง",
    en: "Licensing Office — Tel Aviv & Center",
    addr: "HaSadan 8, Gav Yam Building (Floor 2), Holon",
    city: "โฮลอน",
    lat: 32.0216677,
    lng: 34.8030157,
    hours: "อา.-พฤ. 08:00-13:00 · พ. 15:30-17:30",
    src: "gov.il (ยังไม่ได้ตรวจซ้ำ ตรวจเวลากับ GoVisit ก่อนไป)"
  },
  {
    cat: "license",
    name: "สำนักงานใบขับขี่ เขตไฮฟา/เหนือ",
    en: "Licensing Office — Haifa & North",
    addr: "I Way Complex, HaHistadrut 271, Haifa",
    city: "ไฮฟา",
    lat: 32.8123130,
    lng: 35.0705520,
    hours: "อา.-พฤ. 08:00-13:00 · อา.และพ. 15:30-17:30",
    src: "gov.il (ยังไม่ได้ตรวจซ้ำ ตรวจเวลากับ GoVisit ก่อนไป)"
  },
  {
    cat: "license",
    name: "สำนักงานใบขับขี่ เขตเบียร์เชวา/ใต้",
    en: "Licensing Office — Beersheba & South",
    addr: "HaManof 5, Beersheba",
    city: "เบียร์เชวา",
    lat: 31.2284352,
    lng: 34.8105838,
    hours: "เวลาทำการ: ตรวจ gov.il / GoVisit ก่อนไป",
    src: "gov.il (ยังไม่ได้ตรวจซ้ำ ตรวจเวลากับ GoVisit ก่อนไป)"
  }
];
