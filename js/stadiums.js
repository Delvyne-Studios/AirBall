/* ============================================================
   AIRBALL — court finishes
   Eight basketball courts. One shared geometry; each finish swaps
   floor tone, paint colour, line colour and room light. No rooftops,
   no neon, no lava: just very good-looking basketball floors.
   ============================================================ */
(function(){
  const AB = window.AB = window.AB || {};
  const U = AB.U, C = AB.C;
  const W = C.W, H = C.H;
  const S = AB.Stadiums = {};

  /* The empty palette on the classic entry means "use every original
     constant", so that floor is pixel-for-pixel the one that has
     always been in the game. */
  const MAPLE = {};

  const PARQUET = {
    room: ['#050705', '#0a0f0a', '#0d1410', '#040705'],
    truss: '130,150,125',
    lamp: '#ffe3b0',
    wall: ['#080d09', '#0d1410', '#050806'],
    ghost: '#e7f0dc',
    hazeIn: 'rgba(120,160,110,.05)',
    hazeMid: 'rgba(70,100,60,.025)',
    wood: ['#8d6a3f', '#a98450', '#c09a63', '#a9834f'],
    plankA: '255,232,190', plankB: '70,40,14',
    grain: '80,45,16', joint: '48,28,10',
    line: '244,238,220', lane: '#1f4d3a', mark: '#f4eedc',
    sheen: '255,238,205', parquet: true
  };

  const WALNUT = {
    room: ['#04060a', '#070c14', '#0a1018', '#030508'],
    truss: '120,140,175',
    lamp: '#cfe0ff',
    wall: ['#060c14', '#0a111b', '#040709'],
    ghost: '#cfe0ff',
    hazeIn: 'rgba(90,130,190,.06)',
    hazeMid: 'rgba(40,70,120,.03)',
    wood: ['#2a1a16', '#3a2620', '#4a3129', '#39241e'],
    plankA: '255,220,180', plankB: '0,0,0',
    grain: '18,9,5', joint: '10,5,3',
    line: '232,238,245', lane: '#0e1319', mark: '#eef4fb',
    sheen: '190,215,255'
  };

  const ASH = {
    room: ['#0c0d0f', '#14161a', '#1a1d22', '#0a0b0d'],
    truss: '170,170,165',
    lamp: '#fff8ee',
    wall: ['#14161a', '#1b1e24', '#0b0c0f'],
    ghost: '#ffffff',
    hazeIn: 'rgba(230,226,215,.045)',
    hazeMid: 'rgba(160,156,145,.02)',
    wood: ['#d8cdbc', '#e6ddcd', '#f0e9dc', '#ddd2c0'],
    plankA: '255,255,255', plankB: '120,110,95',
    grain: '150,138,120', joint: '170,160,145',
    line: '43,43,43', lane: '#333333', mark: '#2f2f2f',
    sheen: '255,255,255'
  };

  const TERRACOTTA = {
    room: ['#0d0705', '#170d09', '#1d120c', '#0a0504'],
    truss: '165,125,100',
    lamp: '#ffcf9a',
    wall: ['#150c08', '#1d120c', '#0b0604'],
    ghost: '#ffd9b0',
    hazeIn: 'rgba(210,120,60,.06)',
    hazeMid: 'rgba(140,70,30,.03)',
    wood: ['#a5623a', '#c07a4a', '#cf8b55', '#b06c40'],
    plankA: '255,225,190', plankB: '80,35,15',
    grain: '90,45,20', joint: '70,35,15',
    line: '255,240,220', lane: '#8c3a2a', mark: '#fff2e0',
    sheen: '255,206,150'
  };

  const ROSEWOOD = {
    room: ['#080506', '#100a0c', '#150d10', '#060304'],
    truss: '170,135,135',
    lamp: '#ffd9c8',
    wall: ['#120b0d', '#180f12', '#0a0507'],
    ghost: '#ffe2d2',
    hazeIn: 'rgba(190,120,105,.055)',
    hazeMid: 'rgba(110,60,55,.028)',
    wood: ['#5d2a24', '#76382e', '#8d4638', '#6c3228'],
    plankA: '255,220,200', plankB: '26,8,6',
    grain: '42,16,12', joint: '28,10,8',
    line: '250,240,226', lane: '#1b3a5c', mark: '#f7ede2',
    sheen: '255,214,196'
  };

  const BAMBOO = {
    room: ['#070806', '#0d100b', '#121610', '#050605'],
    truss: '150,160,130',
    lamp: '#fff1cd',
    wall: ['#0a0d09', '#10140f', '#060806'],
    ghost: '#f4f1de',
    hazeIn: 'rgba(190,200,150,.05)',
    hazeMid: 'rgba(110,130,80,.025)',
    wood: ['#c9a86a', '#dcc089', '#ecd6a2', '#d2b37b'],
    plankA: '255,248,225', plankB: '92,68,30',
    grain: '120,88,42', joint: '96,70,32',
    line: '250,247,236', lane: '#0f5f59', mark: '#ffffff',
    sheen: '255,244,214'
  };

  const SLATE = {
    room: ['#06070a', '#0b0d12', '#101319', '#040507'],
    truss: '150,160,175',
    lamp: '#e8f0ff',
    wall: ['#0a0c11', '#101319', '#05070a'],
    ghost: '#e8eef8',
    hazeIn: 'rgba(160,175,195,.05)',
    hazeMid: 'rgba(80,95,115,.026)',
    wood: ['#4a4e55', '#5b6068', '#696f78', '#555a62'],
    plankA: '255,255,255', plankB: '0,0,0',
    grain: '30,33,38', joint: '22,25,30',
    line: '252,252,252', lane: '#24272c', mark: '#f6f8fa',
    sheen: '255,255,255'
  };

  S.LIST = [
    {
      id: 'maple', name: 'MAPLE CLASSIC', tag: 'THE ORIGINAL HARDWOOD',
      swatch: ['#a9703a', '#e0b070', '#c8102e'], pal: MAPLE,
      meta: {
        beam: '#b4d2ff', beamAlpha: .13,
        pool: '#bed7ff', poolAlpha: .055,
        ribbon: '#ffc247', ribbonA: '#ffa028',
        reflect: { a: 'rgba(120,75,35,0)', b: 'rgba(110,68,30,.28)', c: 'rgba(60,35,14,.55)' }
      }
    },
    {
      id: 'parquet', name: 'GARDEN PARQUET', tag: 'HONEY PARQUET · DEEP GREEN PAINT',
      swatch: ['#c09a63', '#1f4d3a', '#efe8d6'], pal: PARQUET,
      meta: {
        beam: '#ffe6bd', beamAlpha: .10,
        pool: '#ffe2b4', poolAlpha: .05,
        ribbon: '#d9cba6', ribbonA: '#3f6b4e',
        reflect: { a: 'rgba(70,90,50,0)', b: 'rgba(60,80,45,.24)', c: 'rgba(24,34,18,.55)' }
      }
    },
    {
      id: 'walnut', name: 'MIDNIGHT WALNUT', tag: 'DARK STAIN · WHITE LINES',
      swatch: ['#3a2620', '#0e1319', '#e8eef5'], pal: WALNUT,
      meta: {
        beam: '#b8d4ff', beamAlpha: .10,
        pool: '#a8c8ff', poolAlpha: .05,
        ribbon: '#9fb6d6', ribbonA: '#2a4a6a',
        reflect: { a: 'rgba(30,50,80,0)', b: 'rgba(24,42,68,.26)', c: 'rgba(8,14,24,.6)' }
      }
    },
    {
      id: 'ash', name: 'IVORY ASH', tag: 'PALE FLOOR · GRAPHITE PAINT',
      swatch: ['#e6ddcd', '#333333', '#ffffff'], pal: ASH,
      meta: {
        beam: '#fff6e6', beamAlpha: .11,
        pool: '#fff4e2', poolAlpha: .055,
        ribbon: '#b9b2a4', ribbonA: '#8c8478',
        reflect: { a: 'rgba(180,175,165,0)', b: 'rgba(160,155,145,.22)', c: 'rgba(90,86,78,.5)' }
      }
    },
    {
      id: 'terracotta', name: 'SUNSET TERRACOTTA', tag: 'AMBER WOOD · BURNT SIENNA PAINT',
      swatch: ['#c07a4a', '#8c3a2a', '#ffe0b8'], pal: TERRACOTTA,
      meta: {
        beam: '#ffd0a0', beamAlpha: .11,
        pool: '#ffc08a', poolAlpha: .055,
        ribbon: '#ffbe7e', ribbonA: '#b2552f',
        reflect: { a: 'rgba(140,70,30,0)', b: 'rgba(120,60,26,.26)', c: 'rgba(60,26,10,.55)' }
      }
    },
    {
      id: 'rosewood', name: 'ROSEWOOD HALL', tag: 'MAHOGANY FLOOR · NAVY PAINT',
      swatch: ['#8d4638', '#1b3a5c', '#f7ede2'], pal: ROSEWOOD,
      meta: {
        beam: '#ffd6c4', beamAlpha: .10,
        pool: '#ffc9b2', poolAlpha: .05,
        ribbon: '#e2a86f', ribbonA: '#7a3f2c',
        reflect: { a: 'rgba(110,50,40,0)', b: 'rgba(92,40,32,.26)', c: 'rgba(40,16,12,.58)' }
      }
    },
    {
      id: 'bamboo', name: 'BAMBOO LIGHT', tag: 'PALE BAMBOO · DEEP TEAL PAINT',
      swatch: ['#ecd6a2', '#0f5f59', '#ffffff'], pal: BAMBOO,
      meta: {
        beam: '#fff2d2', beamAlpha: .10,
        pool: '#fff0cc', poolAlpha: .05,
        ribbon: '#cfe3c2', ribbonA: '#3d8a7c',
        reflect: { a: 'rgba(120,140,90,0)', b: 'rgba(104,124,76,.22)', c: 'rgba(48,60,34,.5)' }
      }
    },
    {
      id: 'slate', name: 'SLATE & STEEL', tag: 'GREY FLOOR · WHITE LINES · BLACK PAINT',
      swatch: ['#696f78', '#24272c', '#f8fafc'], pal: SLATE,
      meta: {
        beam: '#e2ecff', beamAlpha: .10,
        pool: '#dce8ff', poolAlpha: .05,
        ribbon: '#b9c4d4', ribbonA: '#4a5462',
        reflect: { a: 'rgba(60,70,85,0)', b: 'rgba(50,58,70,.24)', c: 'rgba(18,22,28,.6)' }
      }
    }
  ];

  S.byId = id => S.LIST.find(s => s.id === id) || S.LIST[0];

  S.build = function(id, theme){
    const st = S.byId(id);
    const Art = AB.Art;
    Art.buildArena(theme, st.pal);
    Art.buildCourt(theme, st.pal);
    return {
      arena: Art.arena,
      court: Art.court,
      seats: Art.seats,
      meta: Object.assign({ id: st.id, name: st.name }, st.meta)
    };
  };

  /* A real in-game look at the court: the actual arena and floor drawn
     from the same code, scaled into a card. Built once per finish, then
     cached as a small canvas so memory stays tiny. */
  const previews = new Map();
  S.preview = function(id, w, h){
    w = Math.round(w || 512);
    h = Math.round(h || 288);
    const key = id + '@' + w + 'x' + h;
    if (previews.has(key)) return previews.get(key);

    const theme = AB.Art.defaultTheme();
    const st = S.byId(id);
    AB.Art.buildArena(theme, st.pal);
    AB.Art.buildCourt(theme, st.pal);

    const cv = U.mkCanvas(w, h);
    const g = cv.getContext('2d');
    g.fillStyle = '#05070b';
    g.fillRect(0, 0, w, h);
    g.drawImage(AB.Art.arena, 0, 0, W, H, 0, 0, w, h);

    const cropTop = 700;
    const cropH = H - cropTop;
    const dx = 0;
    const dy = h * cropTop / H;
    g.drawImage(AB.Art.court, 0, cropTop, W, cropH, dx, dy, w, h * cropH / H);

    // gentle card vignette so text sits cleanly on top
    const vg = g.createLinearGradient(0, 0, 0, h);
    vg.addColorStop(0, 'rgba(3,5,8,.55)');
    vg.addColorStop(.42, 'rgba(3,5,8,0)');
    vg.addColorStop(.72, 'rgba(3,5,8,.05)');
    vg.addColorStop(1, 'rgba(3,5,8,.8)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);

    previews.set(key, cv);
    return cv;
  };

  /* A little dust drifting through the light. Nothing flashing — just
     enough movement that the room feels occupied. */
  S.dynamic = function(ctx, t, id){
    const st = S.byId(id);
    const col = st.meta.beam || '#cfe4ff';
    const rand = U.rng(3131);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = U.rgba(col, 1);
    for (let i = 0; i < 24; i++){
      const bx = rand() * W, by = rand() * 600;
      const x = bx + Math.sin(t * .12 + i) * 34;
      const y = (by + t * (5 + rand() * 9)) % 640;
      ctx.globalAlpha = .04 + rand() * .045;
      ctx.fillRect(x, y, 1.4, 1.4);
    }
    ctx.restore();
  };
})();
