/* ============================================================
   AIRBALL — constants + roster data
   ============================================================ */
(function(){
  const AB = window.AB = window.AB || {};

  AB.C = {
    W: 1600, H: 900,

    FLOOR_Y: 814,
    COURT_L: 72, COURT_R: 1528,

    RIM_L: 190, RIM_R: 1410,
    RIM_Y: 432,
    RIM_HALF: 47,
    RIM_RADIUS: 5.5,
    BOARD_L_X: 130, BOARD_R_X: 1470,
    BOARD_W: 12,
    BOARD_TOP: 244, BOARD_BOT: 486,

    BALL_R: 17,
    GRAVITY: 2050,
    THREE_DIST: 430,
    DUNK_DIST: 275,
    PLAYER_H: 178,

    QUARTER_TIME: 30,
    OVERTIME_TIME: 30,
    PICKUP_RADIUS: 58,

    /* ---- AIR METER ----
       The meter fills on plays and empties as the fire boost burns.
       Conceding is worth more than scoring, so a player who is getting
       worked still builds towards a comeback.
       FIRE_TIME is game-clock seconds (dead balls, breaks and pauses do
       not tick it down). */
    AIR_SCORE: 0.13,
    AIR_CONCEDED: 0.23,
    AIR_STEAL: 0.12,

    /* After a steal the new handler must settle the ball before he can rise
       into a shot or dunk. This stops the "strip then instantly launch"
       shoot-spam that made steals feel like a free bucket. */
    STEAL_SHOOT_CD: 0.55,
    /* A grounded steal now has a short, fair wind-up. Both players get it, so
       a sharp handler can read the reach and slip away before contact — the
       same window the Legend uses to dodge. */
    STEAL_WINDUP: 0.15,
    FIRE_TIME: 15,
    FIRE_SPEED: 1.30,
    FIRE_ACC: 1.20,      // +20% shot accuracy while on fire (never a guaranteed make)
    FIRE_BLOCK: 1.30,    // wider block reach while on fire

    P1_COLOR: '#37d9ff',
    P2_COLOR: '#ff6440'
  };

  /* 5 CORE IMPACTFUL STATS:
     spd = Speed & court mobility
     sht = Pure shooting accuracy & range
     dnk = Dunk power, takeoff launch range & vertical lift
     def = Defense, steal strip chance & contest pressure
     hdl = Ball handling, crossover burst strength & ball security
  */
  AB.STAT_KEYS = ['spd', 'sht', 'dnk', 'def', 'hdl'];
  AB.STAT_LABELS = {
    spd: 'SPEED',
    sht: 'SHOOTING',
    dnk: 'DUNK',
    def: 'DEFENSE',
    hdl: 'HANDLING'
  };

  AB.overall = function(a){
    const w = { spd: .20, sht: .24, dnk: .18, def: .20, hdl: .18 };
    let s = 0, t = 0;
    for (const k in w){ s += (a[k] || 0) * w[k]; t += w[k]; }
    return Math.round(s / t);
  };

  const P = (o) => {
    o.ovr = AB.overall(o.attrs);
    o.height = o.body.h;
    o.reach = 1 + (o.body.h - 1) * 0.9;
    return o;
  };

  AB.ROSTER = [
    P({
      id:'curry', name:'Stephen Curry', first:'STEPHEN', short:'CURRY', nick:'“CHEF CURRY”', num:'30',
      card:'images players/Final Cards/Curry.png',
      team:'Golden State Warriors', abbr:'GSW', sig:'LIMITLESS RANGE · QUICK TRIGGER',
      colors:{ primary:'#1D428A', secondary:'#FFC72C', dark:'#0A1836', jersey:'#1D428A', trim:'#FFC72C', text:'#FFC72C' },
      skin:'#d89f72', skinShade:'#af7348', skinLight:'#f0b88d',
      hair:{ style:'curly_fade', color:'#221711', light:'#3e2d22' },
      facial:'goatee', beard:'#241a14',
      eyes:'#4a311b', brows:'#1c140e',
      headband:null, sleeve:'#FFC72C', wrist:'#FFC72C', armband:null,
      body:{ h:.97, build:.88, shoulders:.94 },
      attrs:{ spd:95, sht:99, dnk:62, def:86, hdl:99 },
      style:'Greatest shooter of all time. Deadly from any spot on the floor.'
    }),
    P({
      id:'lebron', name:'LeBron James', first:'LEBRON', short:'LEBRON', nick:'“THE KING”', num:'23',
      card:'images players/Final Cards/James.png',
      team:'Los Angeles Lakers', abbr:'LAL', sig:'FREIGHT TRAIN · ALL-AROUND BEAST',
      colors:{ primary:'#552583', secondary:'#FDB927', dark:'#1C0E33', jersey:'#552583', trim:'#FDB927', text:'#FDB927' },
      skin:'#7b4d2c', skinShade:'#593319', skinLight:'#9c6640',
      hair:{ style:'buzz', color:'#140e0c', light:'#281c18' },
      facial:'full_beard', beard:'#17100d',
      eyes:'#26180f', brows:'#140e0c',
      headband:'#552583', sleeve:'#1a1a1e', wrist:'#FDB927', armband:null,
      body:{ h:1.06, build:1.10, shoulders:1.12 },
      attrs:{ spd:95, sht:92, dnk:99, def:97, hdl:97 },
      style:'Unstoppable freight train with unmatched raw power and elite court vision.'
    }),
    P({
      id:'jordan', name:'Michael Jordan', first:'MICHAEL', short:'JORDAN', nick:'“AIR JORDAN”', num:'23',
      card:'images players/Final Cards/Jordan.png',
      team:'Chicago Bulls', abbr:'CHI', sig:'TAKE FLIGHT · KILLER INSTINCT',
      colors:{ primary:'#CE1141', secondary:'#111111', dark:'#2A050C', jersey:'#CE1141', trim:'#ffffff', text:'#ffffff' },
      skin:'#724424', skinShade:'#512d14', skinLight:'#945e37',
      hair:{ style:'bald', color:'#140d0a', light:'#261a15' },
      facial:'mj_mustache', beard:'#19100c',
      eyes:'#22140b', brows:'#140d0a',
      headband:null, sleeve:null, wrist:'#ffffff', armband:'#CE1141',
      body:{ h:1.01, build:1.00, shoulders:1.02 },
      attrs:{ spd:98, sht:97, dnk:99, def:99, hdl:96 },
      style:'The undisputed standard. Unstoppable hangtime, lethal jumper, lockdown defense.'
    }),
    P({
      id:'kobe', name:'Kobe Bryant', first:'KOBE', short:'KOBE', nick:'“BLACK MAMBA”', num:'24',
      card:'images players/Final Cards/Kobe.png',
      team:'Los Angeles Lakers', abbr:'LAL', sig:'MAMBA MENTALITY · UNGUARDABLE',
      colors:{ primary:'#FDB927', secondary:'#552583', dark:'#3A2A05', jersey:'#FDB927', trim:'#552583', text:'#552583' },
      skin:'#8c5631', skinShade:'#693a1d', skinLight:'#ab724b',
      hair:{ style:'buzz_taper', color:'#150f0d', light:'#291d19' },
      facial:'stubble', beard:'#1a120e',
      eyes:'#23150d', brows:'#150f0d',
      headband:null, sleeve:'#552583', wrist:'#552583', armband:null,
      body:{ h:1.00, build:.98, shoulders:1.01 },
      attrs:{ spd:95, sht:97, dnk:96, def:95, hdl:96 },
      style:'Relentless footwork and fearless shot-making in the clutch.'
    }),
    P({
      id:'durant', name:'Kevin Durant', first:'KEVIN', short:'DURANT', nick:'“SLIM REAPER”', num:'35',
      card:'images players/Final Cards/Durant.png',
      team:'Phoenix Suns', abbr:'PHX', sig:'7-FOOT SNIPER · UNCONTESTABLE',
      colors:{ primary:'#1D1160', secondary:'#E56020', dark:'#0C0728', jersey:'#1D1160', trim:'#E56020', text:'#E56020' },
      skin:'#673c20', skinShade:'#492612', skinLight:'#855232',
      hair:{ style:'buzz', color:'#130e0c', light:'#251b18' },
      facial:'goatee', beard:'#17100c',
      eyes:'#20130a', brows:'#130e0c',
      headband:null, sleeve:null, wrist:'#E56020', armband:null,
      body:{ h:1.09, build:.86, shoulders:.96 },
      attrs:{ spd:90, sht:99, dnk:92, def:89, hdl:89 },
      style:'Seven-foot sharpshooter who can elevate and drain over anyone.'
    }),
    P({
      id:'giannis', name:'Giannis Antetokounmpo', first:'GIANNIS', short:'GIANNIS', nick:'“GREEK FREAK”', num:'34',
      card:'images players/Final Cards/Giannis.png',
      team:'Milwaukee Bucks', abbr:'MIL', sig:'SUPERHUMAN REACH · RIM DESTROYER',
      colors:{ primary:'#00471B', secondary:'#EEE1C6', dark:'#03240E', jersey:'#00471B', trim:'#EEE1C6', text:'#EEE1C6' },
      skin:'#57341b', skinShade:'#3d210e', skinLight:'#744a2c',
      hair:{ style:'fade', color:'#120d0b', light:'#241a16' },
      facial:'short_beard', beard:'#160e0a',
      eyes:'#1e120a', brows:'#120d0b',
      headband:null, sleeve:null, wrist:'#EEE1C6', armband:null,
      body:{ h:1.09, build:1.08, shoulders:1.10 },
      attrs:{ spd:95, sht:80, dnk:99, def:98, hdl:86 },
      style:'Ridiculous wingspan and freak athleticism that turns the paint into a warzone.'
    }),
    P({
      id:'doncic', name:'Luka Dončić', first:'LUKA', short:'LUKA', nick:'“LUKA MAGIC”', num:'77',
      card:'images players/Final Cards/Doncic.png',
      team:'Dallas Mavericks', abbr:'DAL', sig:'STEPBACK WIZARD · TRIPLE-DOUBLE',
      colors:{ primary:'#00538C', secondary:'#B8C4CA', dark:'#001A2E', jersey:'#00538C', trim:'#B8C4CA', text:'#B8C4CA' },
      skin:'#e2b994', skinShade:'#bf936f', skinLight:'#f5d0b0',
      hair:{ style:'wavy', color:'#3a2416', light:'#543725' },
      facial:'stubble', beard:'#422b1c',
      eyes:'#302014', brows:'#26180f',
      headband:null, sleeve:null, wrist:'#00538C', armband:null,
      body:{ h:1.03, build:1.06, shoulders:1.04 },
      attrs:{ spd:86, sht:96, dnk:70, def:86, hdl:99 },
      style:'Master of tempo and stepback wizardry. Makes the hardest shots look effortless.'
    }),
    P({
      id:'shaq', name:"Shaquille O'Neal", first:'SHAQ', short:'SHAQ', nick:'“THE DIESEL”', num:'34',
      card:'images players/Final Cards/Shaq.png',
      team:'Los Angeles Lakers', abbr:'LAL', sig:'MOST DOMINANT EVER · RIM CRUSHER',
      colors:{ primary:'#552583', secondary:'#FDB927', dark:'#1C0E33', jersey:'#552583', trim:'#FDB927', text:'#FDB927' },
      skin:'#593319', skinShade:'#3e200e', skinLight:'#784a29',
      hair:{ style:'bald', color:'#130d0a', light:'#241814' },
      facial:'goatee', beard:'#170f0b',
      eyes:'#1e1208', brows:'#130d0a',
      headband:null, sleeve:null, wrist:'#FDB927', armband:null,
      body:{ h:1.12, build:1.32, shoulders:1.24 },
      attrs:{ spd:85, sht:86, dnk:99, def:97, hdl:78 },
      style:'The most physically dominant force in basketball history. Backboard breaker.'
    }),
    P({
      id:'bird', name:'Larry Bird', first:'LARRY', short:'BIRD', nick:'“LARRY LEGEND”', num:'33',
      card:'images players/Final Cards/Bird.png',
      team:'Boston Celtics', abbr:'BOS', sig:'COLD-BLOODED · UNSTOPPABLE SHOT',
      colors:{ primary:'#007A33', secondary:'#BA9653', dark:'#00281A', jersey:'#007A33', trim:'#BA9653', text:'#BA9653' },
      skin:'#e0b48e', skinShade:'#bd8d67', skinLight:'#f3cfad',
      hair:{ style:'wavy', color:'#8a6a3f', light:'#b08b56' },
      facial:'stubble', beard:'#6a4a2a',
      eyes:'#3a5a7a', brows:'#6a4a2a',
      headband:null, sleeve:null, wrist:'#BA9653', armband:null,
      body:{ h:1.04, build:.94, shoulders:.98 },
      attrs:{ spd:86, sht:99, dnk:78, def:90, hdl:93 },
      style:'Deadly from anywhere with ice in his veins and one of the purest strokes ever.'
    }),
    P({
      id:'jokic', name:'Nikola Jokić', first:'NIKOLA', short:'JOKIC', nick:'“THE JOKER”', num:'15',
      card:'images players/Final Cards/Jokic.png',
      team:'Denver Nuggets', abbr:'DEN', sig:'SOMBOR SHUFFLE · HOOPS IQ',
      colors:{ primary:'#0E2240', secondary:'#FEC524', dark:'#050d1c', jersey:'#0E2240', trim:'#FEC524', text:'#FEC524' },
      skin:'#e8c2a2', skinShade:'#c69e7e', skinLight:'#f9d9bd',
      hair:{ style:'crew', color:'#3c2817', light:'#563d28' },
      facial:'stubble', beard:'#4a3421',
      eyes:'#322216', brows:'#2a1b10',
      headband:null, sleeve:null, wrist:'#FEC524', armband:null,
      body:{ h:1.06, build:1.14, shoulders:1.08 },
      attrs:{ spd:84, sht:96, dnk:78, def:89, hdl:95 },
      style:'Softest touch in the league with legendary basketball genius.'
    })
  ];

  /* per-athlete head proportions used by the face renderer */
  const FACE = {
    curry:  { w:.95, jaw:.98, len:1.00, eye:1.03, nose:1.00, lip:1.00, brow:.92 },
    lebron: { w:1.06, jaw:1.12, len:.98, eye:1.00, nose:1.15, lip:1.10, brow:1.12 },
    jordan: { w:1.00, jaw:1.04, len:1.02, eye:1.00, nose:1.02, lip:.98, brow:1.05 },
    kobe:   { w:.98, jaw:1.02, len:1.03, eye:1.00, nose:1.00, lip:.95, brow:1.00 },
    durant: { w:.94, jaw:.95, len:1.06, eye:.98, nose:1.06, lip:.95, brow:.96 },
    giannis:{ w:1.00, jaw:1.08, len:1.08, eye:1.00, nose:1.20, lip:1.12, brow:1.05 },
    doncic: { w:1.03, jaw:1.00, len:.99, eye:1.00, nose:1.05, lip:1.05, brow:.95 },
    shaq:   { w:1.09, jaw:1.16, len:.97, eye:.98, nose:1.18, lip:1.12, brow:1.08 },
    bird:   { w:1.02, jaw:1.03, len:1.05, eye:.98, nose:1.12, lip:1.02, brow:.98 },
    jokic:  { w:1.04, jaw:1.02, len:1.00, eye:.98, nose:1.12, lip:1.06, brow:.94 }
  };
  for (const p of AB.ROSTER){
    p.face = Object.assign({ w:1, jaw:1, len:1, eye:1, nose:1, lip:1, brow:1 }, FACE[p.id] || {});
  }

  AB.byId = id => AB.ROSTER.find(p => p.id === id);
  AB.DEFAULT_P1 = 'jordan';
  AB.DEFAULT_P2 = 'lebron';
})();
