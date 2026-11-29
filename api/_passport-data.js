/* The Sahra Passport: checkpoints and rules (29 Nov 2026)
   ---------------------------------------------------------------------------
   One copy, read by the server (api/passport.js) and by the page build (build.js).
   The leading underscore keeps Vercel from turning this file into an endpoint.

   Every pin was checked by Claude in Google Maps satellite view on 29 Nov 2026 (read only) and moved
   onto a public, paved or open spot. Faheem's choices on 29 Nov: Ras Al Khor stays at the Flamingo Hide
   lay-by and stays live with the sanctuary's hours (Google shows the sanctuary as temporarily closed);
   Al Quaa uses the pin Faheem sent (23.557989, 54.743762: a flat area beside Razeen Road, safe for all cars); Wadi Naqab moves to the dam's public area.
   Stamp art (29 Nov 2026): the launch carousel's stamp set (claude/HANDOFF-Website-passport-stamps-29-Nov-2026.md), web size,
   with a gold file for golden stamps; the not-yet-collected look is a CSS filter on the same file.
   The stall pin waits for the exact pin from Faheem: until `lat` is set, the stall stamp is off.

   kind: 'true' = the piece is drawn from this place; 'assigned' = the piece is hunted here only
   (copy must never say it was drawn from or inspired by an assigned place); 'city' = starter stamp. */
'use strict';

const LAUNCH_AT = '2026-11-29T00:00:00+04:00';   /* stamps open as soon as the push is live (Faheem, 29 Nov: "As soon as I push") */
const TZ_OFFSET_MIN = 240;                        /* UAE time, no daylight saving */

const CREDIT = { stamp: 15, golden: 30, city: 5, night: 5, set7: 50, stall: 15, cap: 150 };
const RULES = {
  maxAccuracyM: 100,        /* the phone's reported accuracy must be under this */
  maxSpeedMs: 7,            /* about 25 km/h: faster means driving ("Park first, then tap") */
  journeyKm: 200,           /* two stamps further apart than this ... */
  journeyMin: 30,           /* ... within this many minutes is impossible */
  goldenMin: 30             /* golden: within 30 minutes of the place's sunrise or sunset */
};

/* windows: [{ months:[1..12] (optional), days:[0..6 Sun=0] (optional), dates:['2026-12-04'] (optional),
   from:'HH:MM', to:'HH:MM' }] in UAE time. A checkpoint with windows only works inside one of them. */
const CHECKPOINTS = [
  { id: 'al-quaa', name: 'Al Quaa', ar: 'القوع', emirate: 'Abu Dhabi', lat: 23.557989, lng: 54.743762, r: 300, kind: 'true',
    piece: 'Al Quaa Galaxy Tee', art: '/assets/passport/stamps/v2/al-quaa-440.webp', gold: '/assets/passport/stamps/v2/al-quaa-gold-440.webp', handles: ['al-quaa-galaxy-regular', 'al-quaa-galaxy-oversized'],
    place: '/locations/al-quaa-desert/', night: true, sets: ['desert'] },
  { id: 'liwa', name: 'Liwa, Moreeb Dune', ar: 'ليوا، تل مرعب', emirate: 'Abu Dhabi', lat: 22.977143, lng: 53.787515, r: 300, kind: 'true',
    piece: 'Empty Quarter Tee', art: '/assets/passport/stamps/v2/liwa-440.webp', gold: '/assets/passport/stamps/v2/liwa-gold-440.webp', handles: ['empty-quarter-regular', 'empty-quarter-oversized'],
    place: '/locations/liwa/', sets: ['desert'] },
  { id: 'wadi-naqab', name: 'Wadi Naqab', ar: 'وادي نقب', emirate: 'Ras Al Khaimah', lat: 25.69287, lng: 56.04144, r: 200, kind: 'true',
    piece: 'Hajar Mountains Tee', art: '/assets/passport/stamps/v2/wadi-naqab-440.webp', gold: '/assets/passport/stamps/v2/wadi-naqab-gold-440.webp', handles: ['hajar-mountains-regular', 'hajar-mountains-oversized'],
    place: '/locations/wadi-naqab/', sets: ['mountains'] },
  { id: 'al-hamra', name: 'Al Jazirah Al Hamra', ar: 'الجزيرة الحمراء', emirate: 'Ras Al Khaimah', lat: 25.71204, lng: 55.79625, r: 300, kind: 'true',
    piece: 'Al Hamra Pearl Diver Tee', art: '/assets/passport/stamps/v2/al-hamra-440.webp', gold: '/assets/passport/stamps/v2/al-hamra-gold-440.webp', handles: ['al-hamra-pearl-diver-tee-regular', 'al-hamra-pearl-diver-tee-oversized', 'al-hamra-pearl-diver-tee-super-oversized'],
    place: '/locations/al-jazirah-al-hamra/', sets: ['coast'] },
  { id: 'khor-fakkan', name: 'Khor Fakkan Bay', ar: 'خليج خورفكان', emirate: 'Sharjah', lat: 25.3515, lng: 56.3550, r: 400, kind: 'true',
    piece: 'Khor Fakkan Bay Tee', art: '/assets/passport/stamps/v2/khor-fakkan-440.webp', gold: '/assets/passport/stamps/v2/khor-fakkan-gold-440.webp', handles: ['khor-fakkan-bay-tee-regular', 'khor-fakkan-bay-tee-oversized', 'khor-fakkan-bay-tee-super-oversized'],
    place: '/locations/khor-fakkan-beach/', sets: ['coast'] },
  { id: 'al-aqah', name: 'Al Aqah', ar: 'العقة', emirate: 'Fujairah', lat: 25.5136, lng: 56.3657, r: 300, kind: 'true',
    piece: 'Al Aqah Reef Tee', art: '/assets/passport/stamps/v2/al-aqah-440.webp', gold: '/assets/passport/stamps/v2/al-aqah-gold-440.webp', handles: ['al-aqah-reef-tee-regular', 'al-aqah-reef-tee-oversized', 'al-aqah-reef-tee-super-oversized'],
    place: '/locations/snoopy-island/', sets: ['coast'] },
  { id: 'ras-al-khor', name: 'Ras Al Khor', ar: 'رأس الخور', emirate: 'Dubai', lat: 25.1925, lng: 55.3106, r: 100, kind: 'true',
    piece: 'Ras Al Khor Hoodie', art: '/assets/passport/stamps/v2/ras-al-khor-440.webp', gold: '/assets/passport/stamps/v2/ras-al-khor-gold-440.webp', handles: ['ras-al-khor-hoodie', 'ras-al-khor-hoodie-oversized'],
    place: '/locations/ras-al-khor/', sets: ['coast'],
    /* Dubai Municipality's published sanctuary hours (dm.gov.ae, plan your visit, read 29 Nov 2026) */
    windows: [{ months: [10, 11, 12, 1, 2, 3], from: '07:30', to: '17:30' }, { months: [4, 5, 6, 7, 8, 9], from: '06:00', to: '18:00' }],
    hours: { en: 'Only during the sanctuary’s opening hours: 7:30 AM to 5:30 PM from October to March, 6 AM to 6 PM from April to September.',
             ar: 'خلال ساعات عمل المحمية فقط: من 7:30 صباحًا إلى 5:30 مساءً من أكتوبر إلى مارس، ومن 6 صباحًا إلى 6 مساءً من أبريل إلى سبتمبر.' } },
  { id: 'al-qudra', name: 'Al Qudra Lakes', ar: 'بحيرات القدرة', emirate: 'Dubai', lat: 24.835778, lng: 55.407156, r: 300, kind: 'true',
    piece: 'Al Qudra Lakes Tee', art: '/assets/passport/stamps/v2/al-qudra-440.webp', gold: '/assets/passport/stamps/v2/al-qudra-gold-440.webp', handles: ['al-qudra-lakes-tee-oversized'],
    place: '/locations/love-lake/', sets: ['desert'] },
  { id: 'al-rafisah', name: 'Al Rafisah Dam', ar: 'سد الرفيصة', emirate: 'Sharjah', lat: 25.3478, lng: 56.3083, r: 300, kind: 'assigned',
    piece: 'Khor Fakkan Hoodie', art: '/assets/passport/stamps/v2/al-rafisah-440.webp', gold: '/assets/passport/stamps/v2/al-rafisah-gold-440.webp', handles: ['khor-fakkan-hoodie-oversized'],
    place: '/locations/al-rafisah-dam/', sets: ['mountains'] },
  { id: 'dibba', name: 'Dibba', ar: 'دبا', emirate: 'Fujairah', lat: 25.6068, lng: 56.2900, r: 400, kind: 'assigned',
    piece: 'Barr & Bahr Hoodie', art: '/assets/passport/stamps/v2/dibba-440.webp', gold: '/assets/passport/stamps/v2/dibba-gold-440.webp', handles: ['barr-and-bahr-hoodie'],
    place: '/locations/dibba/', sets: ['coast'] },
  { id: 'ajman', name: 'Ajman Corniche', ar: 'كورنيش عجمان', emirate: 'Ajman', lat: 25.4152, lng: 55.4361, r: 400, kind: 'assigned',
    piece: 'Shams Tee', art: '/assets/passport/stamps/v2/ajman-440.webp', gold: '/assets/passport/stamps/v2/ajman-gold-440.webp', handles: ['shams-tee-regular', 'shams-tee-oversized', 'shams-tee-super-oversized'],
    place: null, sets: ['coast'] },
  { id: 'uaq', name: 'Umm Al Quwain coast', ar: 'ساحل أم القيوين', emirate: 'Umm Al Quwain', lat: 25.5893, lng: 55.5658, r: 400, kind: 'assigned',
    piece: 'The Sahel Polo', art: '/assets/passport/stamps/v2/uaq-440.webp', gold: '/assets/passport/stamps/v2/uaq-gold-440.webp', handles: ['the-sahel-polo'],
    place: null, sets: ['coast'] },
  { id: 'mleiha', name: 'Mleiha', ar: 'مليحة', emirate: 'Sharjah', lat: 25.126345, lng: 55.859439, r: 300, kind: 'assigned',
    piece: 'The Sahra Polo', art: '/assets/passport/stamps/v2/mleiha-440.webp', gold: '/assets/passport/stamps/v2/mleiha-gold-440.webp', handles: ['sand-polo'],
    place: '/locations/mleiha-desert/', sets: ['desert'] },
  { id: 'jebel-jais', name: 'Jebel Jais', ar: 'جبل جيس', emirate: 'Ras Al Khaimah', lat: 25.93824, lng: 56.13050, r: 300, kind: 'assigned',
    piece: 'Sahra Trail Tee, Short and Kit', art: '/assets/passport/stamps/v2/jebel-jais-440.webp', gold: '/assets/passport/stamps/v2/jebel-jais-gold-440.webp', handles: ['sahra-trail-tee', 'sahra-trail-2-in-1-short', 'sahra-trail-kit'],
    place: '/locations/jebel-jais/', sets: ['mountains'] },
  { id: 'hatta', name: 'Hatta', ar: 'حتا', emirate: 'Dubai', lat: 24.785058, lng: 56.113464, r: 400, kind: 'assigned',
    piece: 'The Trailhead Bag', art: '/assets/passport/stamps/v2/hatta-440.webp', gold: '/assets/passport/stamps/v2/hatta-gold-440.webp', handles: ['trailhead-bag'],
    place: '/locations/hatta/', sets: ['mountains'] },
  /* city starters: the brand mark, AED 5 */
  { id: 'city-dubai', name: 'Al Seef, Dubai Creek', ar: 'السيف، خور دبي', emirate: 'Dubai', lat: 25.26074, lng: 55.30911, r: 300, kind: 'city', art: '/assets/passport/stamps/v2/city-dubai-440.webp' },
  { id: 'city-abudhabi', name: 'Abu Dhabi Corniche', ar: 'كورنيش أبوظبي', emirate: 'Abu Dhabi', lat: 24.47419, lng: 54.34019, r: 400, kind: 'city', art: '/assets/passport/stamps/v2/city-abudhabi-440.webp' },
  { id: 'city-sharjah', name: 'Al Majaz Waterfront', ar: 'واجهة المجاز المائية', emirate: 'Sharjah', lat: 25.32743, lng: 55.38740, r: 300, kind: 'city', art: '/assets/passport/stamps/v2/city-sharjah-440.webp' },
  /* our stall: live only during stall hours. lat stays null until Faheem sends the exact pin. */
  { id: 'stall', name: 'Our stall, Marjan Winter Garden', ar: 'جناحنا، حديقة الشتاء في المرجان', emirate: 'Ras Al Khaimah', lat: null, lng: null, r: 150, kind: 'stall', art: '/assets/passport/stamps/v2/stall-440.webp',
    windows: [{ dates: ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-18', '2026-12-19', '2026-12-20'], from: '16:00', to: '22:00' }],
    hours: { en: 'Only at our stall, Fridays to Sundays 4 to 10 PM on 4 to 6, 11 to 13 and 18 to 20 December.',
             ar: 'في جناحنا فقط، من الجمعة إلى الأحد من 4 إلى 10 مساءً في 4 إلى 6 و11 إلى 13 و18 إلى 20 ديسمبر.' } }
];

const EMIRATES = ['Abu Dhabi', 'Dubai', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];

module.exports = { LAUNCH_AT, TZ_OFFSET_MIN, CREDIT, RULES, CHECKPOINTS, EMIRATES };
