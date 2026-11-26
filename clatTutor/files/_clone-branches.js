const fs = require('fs');
const path = require('path');
const dir = __dirname;
let src = fs.readFileSync(path.join(dir, 'clat-coaching-jayanagar.html'), 'utf8');

function replaceAll(s, a, b) {
  if (!s.includes(a)) {
    console.warn('MISSING:', a.slice(0, 80));
  }
  return s.split(a).join(b);
}

let wf = src;
const pairs = [
  ['CLAT Coaching Jayanagar | CLATutor Bangalore', 'CLAT Coaching Whitefield | CLATutor Bangalore'],
  ['CLAT coaching at CLATutor Jayanagar, South Bangalore. Watch the campus demo, get directions, and enquire — student login works the same as the main site.', 'CLAT coaching at CLATutor Whitefield, East Bangalore (ITPL / Shubhta Towers). Get directions, enquire for batches — student login works the same as the main site.'],
  ['branch-landing branch-jayanagar', 'branch-landing branch-whitefield'],
  ['aria-label="Jayanagar campus"', 'aria-label="Whitefield campus"'],
  ['Jayanagar campus', 'Whitefield campus'],
  ['South Bangalore · Easy metro access · Foundation · Intensive · Crash batches', 'East Bangalore · ITPL · Above SuperTails · Classroom & weekend batches'],
  ['with Jayanagar batch timings', 'with Whitefield batch timings'],
  ['value="Jayanagar"', 'value="Whitefield"'],
  ['at our Jayanagar centre', 'at our Whitefield centre'],
  ['Foundation batch · Jayanagar', 'Weekend batch · Whitefield'],
  ['Jayanagar 4th Block is perfect for me—Green Line metro and short walks from home. Concept drills here are slow and thorough; I never felt rushed past a topic I didn’t own yet.', 'Whitefield / ITPL works perfectly for me—classes at Shubhta Towers (Above SuperTails) are easy after school. Concept drills here are slow and thorough; I never felt rushed past a topic I didn’t own yet.'],
  ['Crash revision · Jayanagar', 'Crash revision · Whitefield'],
  ['South Bangalore traffic is brutal—this Jayanagar batch timing avoided peak jams. Crash mocks were brutal too, but every paper was discussed line-by-line the next morning.', 'East Bangalore traffic is brutal—this Whitefield weekend batch avoided weekday ITPL jams. Crash mocks were brutal too, but every paper was discussed line-by-line the next morning.'],
  ['Evening batch · Jayanagar', 'Repeater batch · Whitefield'],
  ['I work in Koramangala—Jayanagar evening classes meant I could hit the gym, eat, then revise legal maxims without a cross-city trek. Portal reminders synced with what we covered in the room.', 'I live near Hope Farm—Whitefield classes meant I could revise legal maxims without a cross-city trek. Portal reminders synced with what we covered in the room.'],
  ['Walk through CLATutor Jayanagar—watch the demo video, then open directions on Google Maps.', 'Find CLATutor Whitefield—open directions on Google Maps, then view offline courses for this centre.'],
];
for (const [a, b] of pairs) wf = replaceAll(wf, a, b);

const videoBlock = `            <!-- Video: https://www.youtube.com/watch?v=K-lhWbXnkng (Jayanagar) -->
            <div class="branch-card__embed">
              <iframe
                src="https://www.youtube-nocookie.com/embed/K-lhWbXnkng?rel=0"
                title="CLATutor Jayanagar branch video"
                loading="lazy"
                referrerpolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowfullscreen
              ></iframe>
            </div>`;

const mapPanel = `<a class="branch-card__embed branch-card__embed--map" href="https://maps.app.goo.gl/mBpdcuKJh9aZGgHd6" target="_blank" rel="noopener noreferrer" aria-label="Open CLATutor Whitefield on Google Maps"><span class="branch-card__map-panel"><i class="fa-solid fa-map-location-dot" aria-hidden="true"></i><span>Get directions · Whitefield</span></span></a>`;

if (!wf.includes('K-lhWbXnkng')) {
  console.error('Video block missing after replacements');
  process.exit(1);
}
wf = wf.replace(videoBlock, mapPanel);

wf = replaceAll(wf, 'src="https://www.google.com/maps/embed?origin=mfe&amp;pb=!1m3!2m1!1s12.9326962%2C77.5847188!6i17"', 'src="https://maps.google.com/maps?q=CLATutor+Shubhta+Towers+Whitefield+Main+Road+Bengaluru&amp;z=16&amp;output=embed"');
wf = replaceAll(wf, 'CLATutor Jayanagar branch video', 'CLATutor Whitefield branch video');
wf = replaceAll(wf, 'CLATutor Jayanagar institute location on Google Maps', 'CLATutor Whitefield institute location on Google Maps');
wf = replaceAll(wf, 'aria-label="CLATutor Jayanagar"', 'aria-label="CLATutor Whitefield"');
wf = replaceAll(wf, '>CLATutor Jayanagar</span>', '>CLATutor Whitefield</span>');
wf = replaceAll(wf, '<h3 class="branch-card__title">Jayanagar</h3>', '<h3 class="branch-card__title">Whitefield</h3>');
wf = replaceAll(wf, '<p class="branch-card__line">South Bangalore · Easy metro access</p>', '<p class="branch-card__line">East Bangalore · ITPL · Above SuperTails</p>');
wf = replaceAll(wf, '<p class="branch-card__line">Foundation · Intensive · Crash batches</p>', '<p class="branch-card__line">CLAT weekends &amp; repeaters · Doubt support</p>');
wf = replaceAll(wf, '<span>Jayanagar <a href="https://maps.app.goo.gl/oZpb1ysGubKbwwy47"', '<span>Whitefield <a href="https://maps.app.goo.gl/mBpdcuKJh9aZGgHd6"');

const bodyEnd = `            <p class="branch-card__line">CLAT weekends &amp; repeaters · Doubt support</p>
          </div>`;
const bodyWith = `            <p class="branch-card__line">CLAT weekends &amp; repeaters · Doubt support</p>
            <p class="branch-card__line"><a href="clat-whitefield.html">View Whitefield courses →</a></p>
          </div>`;
if (!wf.includes(bodyEnd)) {
  console.error('body end missing');
  process.exit(1);
}
wf = wf.replace(bodyEnd, bodyWith);

console.log('Whitefield Jayanagar leftover:', (wf.match(/Jayanagar/g) || []).length);
fs.writeFileSync(path.join(dir, 'clat-coaching-whitefield.html'), wf);

let ig = wf;
const igPairs = [
  ['CLAT Coaching Whitefield | CLATutor Bangalore', 'CLAT Coaching Indiranagar | CLATutor Bangalore'],
  ['CLAT coaching at CLATutor Whitefield, East Bangalore (ITPL / Shubhta Towers). Get directions, enquire for batches — student login works the same as the main site.', 'CLAT coaching at CLATutor Indiranagar, East Bangalore (CMH Road, Opp A2B). Get directions, enquire for batches — student login works the same as the main site.'],
  ['branch-landing branch-whitefield', 'branch-landing branch-indiranagar'],
  ['aria-label="Whitefield campus"', 'aria-label="Indiranagar campus"'],
  ['Whitefield campus', 'Indiranagar campus'],
  ['East Bangalore · ITPL · Above SuperTails · Classroom & weekend batches', 'East Bangalore · CMH Road · Metro Pillar 70 · Opp A2B'],
  ['with Whitefield batch timings', 'with Indiranagar batch timings'],
  ['value="Whitefield"', 'value="Indiranagar"'],
  ['at our Whitefield centre', 'at our Indiranagar centre'],
  ['Weekend batch · Whitefield', 'Weekend batch · Indiranagar'],
  ['Whitefield / ITPL works perfectly for me—classes at Shubhta Towers (Above SuperTails) are easy after school. Concept drills here are slow and thorough; I never felt rushed past a topic I didn’t own yet.', 'Indiranagar / CMH Road works perfectly for me—classes near Metro Pillar 70 (Opp A2B) are easy after school. Concept drills here are slow and thorough; I never felt rushed past a topic I didn’t own yet.'],
  ['Crash revision · Whitefield', 'Crash revision · Indiranagar'],
  ['East Bangalore traffic is brutal—this Whitefield weekend batch avoided weekday ITPL jams. Crash mocks were brutal too, but every paper was discussed line-by-line the next morning.', 'East Bangalore traffic is brutal—this Indiranagar weekend batch avoided weekday CMH Road jams. Crash mocks were brutal too, but every paper was discussed line-by-line the next morning.'],
  ['Repeater batch · Whitefield', 'Repeater batch · Indiranagar'],
  ['I live near Hope Farm—Whitefield classes meant I could revise legal maxims without a cross-city trek. Portal reminders synced with what we covered in the room.', 'I live near CMH Road—Indiranagar classes Opp A2B meant I could revise legal maxims without a cross-city trek. Portal reminders synced with what we covered in the room.'],
  ['Find CLATutor Whitefield—open directions on Google Maps, then view offline courses for this centre.', 'Find CLATutor Indiranagar—open directions on Google Maps, then view offline courses for this centre.'],
  ['https://maps.app.goo.gl/mBpdcuKJh9aZGgHd6', 'https://share.google/g5JPjxM630RXT6wr0'],
  ['Open CLATutor Whitefield on Google Maps', 'Open CLATutor Indiranagar on Google Maps'],
  ['Get directions · Whitefield', 'Get directions · Indiranagar'],
  ['src="https://maps.google.com/maps?q=CLATutor+Shubhta+Towers+Whitefield+Main+Road+Bengaluru&amp;z=16&amp;output=embed"', 'src="https://maps.google.com/maps?q=CLATutor+Indiranagar+CMH+Road+Pillar+70+Bengaluru&amp;z=16&amp;output=embed"'],
  ['CLATutor Whitefield institute location on Google Maps', 'CLATutor Indiranagar institute location on Google Maps'],
  ['aria-label="CLATutor Whitefield"', 'aria-label="CLATutor Indiranagar"'],
  ['>CLATutor Whitefield</span>', '>CLATutor Indiranagar</span>'],
  ['<h3 class="branch-card__title">Whitefield</h3>', '<h3 class="branch-card__title">Indiranagar</h3>'],
  ['<p class="branch-card__line">East Bangalore · ITPL · Above SuperTails</p>', '<p class="branch-card__line">East Bangalore · CMH Road · Metro Pillar 70 · Opp A2B</p>'],
  ['clat-whitefield.html">View Whitefield courses →', 'clat-indiranagar.html">View Indiranagar courses →'],
  ['<span>Whitefield <a href="https://share.google/g5JPjxM630RXT6wr0"', '<span>Indiranagar <a href="https://share.google/g5JPjxM630RXT6wr0"'],
];
for (const [a, b] of igPairs) ig = replaceAll(ig, a, b);

console.log('Indiranagar Whitefield leftover:', (ig.match(/Whitefield/g) || []).length);
console.log('Indiranagar Jayanagar leftover:', (ig.match(/Jayanagar/g) || []).length);
fs.writeFileSync(path.join(dir, 'clat-coaching-indiranagar.html'), ig);

// Update JS arrays
function addToArray(file, items, after) {
  let t = fs.readFileSync(file, 'utf8');
  for (const item of items) {
    if (t.includes(item)) continue;
    if (!t.includes(after)) throw new Error('anchor missing in ' + file);
    t = t.replace(after, after + '\n    ' + item);
  }
  fs.writeFileSync(file, t);
}

addToArray(
  path.join(dir, 'js', 'branch-home.js'),
  ["'clat-coaching-whitefield.html',", "'clat-coaching-indiranagar.html',"],
  "'clat-coaching-jayanagar.html',"
);

addToArray(
  path.join(dir, 'cloudfront', 'viewer-request-coaching-only.js'),
  ['"/clat-coaching-whitefield",', '"/clat-coaching-indiranagar"'],
  '"/clat-coaching-yelahanka"'
);

addToArray(
  path.join(dir, 'cloudfront', 'viewer-request-append-html.js'),
  ['"/clat-coaching-whitefield",', '"/clat-coaching-indiranagar"'],
  '"/clat-coaching-yelahanka"'
);

console.log('Done');
