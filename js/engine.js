/* ============================================================
   AIRBALL — engine: state, input, simulation
   ============================================================ */
(function(){
  const AB = window.AB = window.AB || {};
  const U = AB.U, C = AB.C, Art = AB.Art;

  const GAME_KEYS = new Set(['KeyA','KeyD','KeyW','KeyF','KeyL','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','Escape']);

  const Engine = AB.Engine = {
    canvas: null, ctx: null,
    t: 0, last: 0, raf: null,
    mode: 'attract',
    paused: false,
    phase: 'attract',
    players: [],
    ball: null,
    theme: null,
    score: [0, 0],
    quarter: 1,
    clock: C.QUARTER_TIME,
    countdownT: 0,
    deadT: 0,
    deadNext: null,
    breakT: 0,
    awaitShot: false,
    awaitT: 0,
    buzzerBanner: 0,
    particles: [],
    popups: [],
    shake: 0,
    flash: 0,
    slow: 0,
    crowdLevel: 0,
    stats: null,
    keys: {}, pressed: {}, released: {},
    hoops: null,
    attractT: 0,
    attractShotT: 4,
    beat: 0,
    ended: false,

    /* ============================================================
       init
       ============================================================ */
    init(){
      this.canvas = document.getElementById('game');
      this.ctx = this.canvas.getContext('2d');
      this.ctx.imageSmoothingEnabled = true;
      this.hoops = [
        { netKick: 0, netSide: 0, rimFlash: 0 },
        { netKick: 0, netSide: 0, rimFlash: 0 }
      ];
      Art.init(Art.defaultTheme());
      this.setupAttract();

      window.addEventListener('keydown', e => this.onKeyDown(e));
      window.addEventListener('keyup', e => this.onKeyUp(e));
      window.addEventListener('blur', () => {
        this.keys = {}; this.pressed = {}; this.released = {};
        if (this.mode === 'match' && this.phase === 'live' && !this.paused) this.pause();
      });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.mode === 'match' && this.phase === 'live' && !this.paused) this.pause();
      });

      this.last = performance.now();
      const loop = (now) => {
        this.raf = requestAnimationFrame(loop);
        let dt = (now - this.last) / 1000;
        this.last = now;
        if (!(dt > 0)) dt = 0.016;
        dt = Math.min(dt, 0.05);
        this.update(dt);
        this.render();
        this.pressed = {}; this.released = {};
      };
      this.raf = requestAnimationFrame(loop);
    },

    /* ============================================================
       input
       ============================================================ */
    onKeyDown(e){
      const c = e.code;
      if (GAME_KEYS.has(c)) e.preventDefault();
      if (c === 'Escape'){
        if (this.mode === 'match' && this.phase !== 'over') this.togglePause();
        return;
      }
      if (e.repeat) return;
      if (this.mode !== 'match' || this.phase === 'over' || this.paused) return;
      if (!this.keys[c]) this.pressed[c] = true;
      this.keys[c] = true;
      AB.Audio.unlock();
    },

    onKeyUp(e){
      const c = e.code;
      if (GAME_KEYS.has(c)) e.preventDefault();
      if (this.keys[c]) this.released[c] = true;
      this.keys[c] = false;
    },

    down(c){ return !!this.keys[c]; },
    hit(c){ return !!this.pressed[c]; },
    up(c){ return !!this.released[c]; },

    /* ============================================================
       setups
       ============================================================ */
    makePlayer(data, idx){
      const attackDir = idx === 0 ? 1 : -1;
      return {
        idx, data, attackDir,
        jersey: idx,
        isAI: false, ai: null,
        x: idx === 0 ? 620 : 980,
        vx: 0, z: 0, vz: 0,
        facing: attackDir,
        grounded: true,
        state: 'idle', stateT: 0,
        runPhase: 0, moveAmt: 0,
        onFire: false, fireT: 0, streak: 0,
        air: 0, airPop: 0,
        hasBall: false,
        charging: false, chargeT: 0, chargePower: 0, shotDist: 0,
        stealCd: 0, blockT: 0, stumbleT: 0, landT: 0, lockT: 0,
        pickupLock: 0, graceT: 0,
        dribblePhase: 0, ballAnim: { x: 0, y: 0 },
        dunk: null, celebrate: 0,
        mouth: 0, runDust: 0,
        stats: { pts: 0, fga: 0, fgm: 0, dunks: 0, steals: 0, blocks: 0, bestStreak: 0 },
        pose: null
      };
    },

    setupAttract(){
      this.mode = 'attract';
      this.phase = 'attract';
      this.paused = false;
      this.ended = false;
      this.theme = Art.defaultTheme();
      Art.init(this.theme);
      this.players = [this.makePlayer(AB.byId('curry'), 0), this.makePlayer(AB.byId('jordan'), 1)];
      this.players[0].x = 592;
      this.players[1].x = 1042;
      this.players[1].facing = -1;
      this.players[0].hasBall = true;
      this.ball = this.makeBall(592 + 40, C.FLOOR_Y - 100, 'held', 0);
      this.ball.owner = this.players[0];
      this.players[0].dribblePhase = 0.2;
      this.attractT = 0;
      this.attractShotT = 3.6;
      this.score = [0, 0];
      this.quarter = 1;
      this.clock = C.QUARTER_TIME;
      this.particles = [];
      this.popups = [];
      this.stats = null;
    },

    makeBall(x, y, state, ownerIdx){
      return {
        x, y,
        vx: 0, vy: 0,
        r: C.BALL_R,
        rot: 0, spin: 0,
        state, owner: null,
        shooter: null,
        points: 2,
        catchable: true,
        scoreable: false,
        trail: [],
        lastBounce: 0,
        life: 0,
        hitRim: false,
        blocked: false,
        prevY: y,
        flash: 0
      };
    },

    themeFrom(d1, d2){
      return {
        a: { ...d1.colors, name: d1.short },
        b: { ...d2.colors, name: d2.short },
        p1: d1, p2: d2,
        label1: d1.short, label2: d2.short,
        stadium: this.arenaId || 'maple'
      };
    },

    startMatch(d1, d2, opts){
      AB.Audio.unlock();
      opts = opts || {};
      if (!d1) d1 = AB.byId(AB.DEFAULT_P1);
      if (!d2) d2 = AB.byId(AB.DEFAULT_P2);
      this.arenaId = opts.arena || this.arenaId || 'maple';
      this.vsAI = opts.vsAI != null ? !!opts.vsAI : !!this.vsAI;
      this.difficulty = opts.difficulty || this.difficulty || 'medium';
      this.theme = this.themeFrom(d1, d2);
      Art.init(this.theme);
      this.players = [this.makePlayer(d1, 0), this.makePlayer(d2, 1)];
      if (this.vsAI) this.setupAI(this.players[1]);
      this.score = [0, 0];
      this.quarter = 1;
      this.clock = C.QUARTER_TIME;
      this.particles = [];
      this.popups = [];
      this.flash = 0; this.shake = 0; this.slow = 0;
      this.crowdLevel = .35;
      this.ended = false;
      this.awaitShot = false;
      this.buzzerBanner = 0;
      this.hoops.forEach(h => { h.netKick = 0; h.rimFlash = 0; });
      this.mode = 'match';
      this.paused = false;
      this.stats = [this.players[0].stats, this.players[1].stats];
      this.placeTipoff();
      this.phase = 'countdown';
      this.countdownT = 3.6;
      this.deadT = 0;
      AB.Audio.crowd(.45);
      if (AB.UI) AB.UI.enterMatch(this);
    },

    placeTipoff(){
      const [p1, p2] = this.players;
      p1.x = 592; p2.x = 1008;
      for (const p of this.players){
        p.z = 0; p.vx = 0; p.vz = 0; p.grounded = true; p.state = 'idle';
        p.hasBall = false; p.charging = false; p.dunk = null; p.stateT = 0;
        p.facing = p.attackDir;
        p.pickupLock = 0; p.graceT = 0; p.stumbleT = 0; p.lockT = 0;
        p.dribblePhase = 0;
      }
      this.ball = this.makeBall(800, 246, 'loose', -1);
      this.ball.vy = 0;
      this.ball.catchable = true;
      this.ball.scoreable = false;
    },

    placePossession(offIdx){
      const off = this.players[offIdx], def = this.players[1 - offIdx];
      off.x = 800 - off.attackDir * 28;
      def.x = 800 + off.attackDir * 310;
      for (const p of this.players){
        p.z = 0; p.vx = 0; p.vz = 0; p.grounded = true; p.state = 'idle';
        p.charging = false; p.hasBall = false; p.dunk = null;
        p.stumbleT = 0; p.landT = 0; p.lockT = 0; p.pickupLock = 0; p.graceT = 0; p.stateT = 0;
      }
      off.facing = off.attackDir;
      def.facing = -off.attackDir;
      off.hasBall = true;
      this.ball = this.makeBall(off.x + off.facing * 40, C.FLOOR_Y - 90, 'held', offIdx);
      this.ball.owner = off;
      off.dribblePhase = 0;
      this.phase = 'live';
      this.deadT = 0;
      this.deadNext = null;
      this.awaitShot = false;
    },

    restart(){
      const d1 = this.players[0] ? this.players[0].data : AB.byId(AB.DEFAULT_P1);
      const d2 = this.players[1] ? this.players[1].data : AB.byId(AB.DEFAULT_P2);
      this.startMatch(d1, d2, {
        arena: this.arenaId,
        vsAI: this.vsAI,
        difficulty: this.difficulty
      });
    },

    quitToHome(){
      if (AB.UI) AB.UI.leaveMatch();
      this.setupAttract();
    },

    pause(){
      if (this.mode !== 'match' || this.phase === 'over') return;
      this.paused = true;
      this.keys = {}; this.pressed = {}; this.released = {};
      this.players.forEach(p => { if (p.charging) this.cancelCharge(p); });
      if (AB.UI) AB.UI.showPause(this);
      AB.Audio.uiBack();
    },

    resume(){
      if (!this.paused) return;
      this.paused = false;
      if (AB.UI) AB.UI.hideOverlay();
      AB.Audio.ui();
    },

    togglePause(){
      if (this.paused) this.resume(); else this.pause();
    },

    /* ============================================================
       helpers
       ============================================================ */
    rimXFor(p){ return p.attackDir > 0 ? C.RIM_R : C.RIM_L; },
    ownRim(p){ return p.attackDir > 0 ? C.RIM_R : C.RIM_L; },
    distToRim(p){ return Math.abs(p.x - this.ownRim(p)); },
    opponent(p){ return this.players[1 - p.idx]; },
    playerH(p){ return C.PLAYER_H * p.data.body.h; },

    addShake(v){ this.shake = Math.min(34, this.shake + v); },
    doFlash(v){ this.flash = Math.max(this.flash, v); },

    popup(text, x, y, color, size = 34, life = 1.5){
      this.popups.push({ text, x, y, color, size, life, t: 0, vy: -34 });
    },

    burst(x, y, color, n, kind = 'spark', spread = 260){
      for (let i = 0; i < n; i++){
        const a = Math.random() * U.TAU;
        const sp = U.rand(spread, spread * .2);
        this.particles.push({
          kind, x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - (kind === 'spark' ? 120 : 0),
          life: kind === 'confetti' ? U.rand(2.6, 1.6) : U.rand(1, .4),
          t: 0,
          color,
          size: kind === 'confetti' ? U.rand(8, 4) : U.rand(4.5, 1.5),
          rot: Math.random() * U.TAU,
          spin: U.rand(9, -9),
          grav: kind === 'confetti' ? 620 : (kind === 'dust' ? 80 : 1000)
        });
      }
    },

    /* ============================================================
       update
       ============================================================ */
    update(dt){
      this.t += dt;
      this.beat += dt;
      this.shake = Math.max(0, this.shake - dt * 60);
      this.flash = Math.max(0, this.flash - dt * 2.6);
      this.slow = Math.max(0, this.slow - dt);
      this.buzzerBanner = Math.max(0, (this.buzzerBanner || 0) - dt);
      this.crowdLevel = Math.max(0, this.crowdLevel - dt * .18);
      this.updateParticles(dt);
      this.updatePopups(dt);

      if (this.mode === 'attract'){
        this.updateAttract(dt);
        return;
      }
      if (this.paused) return;

      if (this.phase === 'countdown'){
        this.countdownT -= dt;
        this.updatePlayers(dt, false);
        this.updateHoopAnim(dt);
        if (this.countdownT <= 0){
          this.phase = 'live';
          this.countdownT = 0;
          this.ball.vy = 40;
          this.popup('BALL!', 800, 300, '#ffd166', 46, .7);
          AB.Audio.roar(.5);
          this.shakeIt(2);
        }
        return;
      }

      if (this.phase === 'over'){
        this.updatePlayers(dt, false);
        this.updateHoopAnim(dt);
        return;
      }

      if (this.phase === 'break'){
        this.breakT -= dt;
        this.updatePlayers(dt, false);
        this.updateHoopAnim(dt);
        if (this.breakT <= 0) this.afterBreak();
        return;
      }

      if (this.phase === 'dead'){
        this.deadT -= dt;
        this.updatePlayers(dt, false);
        this.updateBall(dt, false);
        this.updateHoopAnim(dt);
        if (this.deadT <= 0 && this.deadNext){
          const fn = this.deadNext;
          this.deadNext = null;
          fn();
        }
        return;
      }

      if (this.phase === 'live'){
        this.clock = Math.max(0, this.clock - dt);
        // Once the horn sounds, nobody gets to start a new play — we only
        // let the ball that is already in the air finish its flight.
        this.updatePlayers(dt, !this.awaitShot);
        this.updateBall(dt, true);
        this.updateHoopAnim(dt);

        // A score (or block) can flip us into the dead-ball phase mid-frame.
        if (this.phase !== 'live') return;

        if (this.awaitShot){
          this.awaitT -= dt;
          if (this.awaitT <= 0) this.endQuarter();
        } else if (this.clock <= 0){
          const shotLive = (this.ball.state === 'shot' && this.ball.shooter) ||
                           (this.ball.state === 'dunk' && this.ball.owner);
          if (shotLive){
            // Shot released before the horn: let it land and count.
            this.awaitShot = true;
            this.awaitT = 2.2;
            this.ball.buzzer = true;
            this.popup('THE HORN!', this.ball.x, this.ball.y - 70, '#ffd166', 22, 1.2);
          } else {
            this.endQuarter();
          }
        }
      }
    },

    shakeIt(v){ this.addShake(v); },

    updateAttract(dt){
      this.attractT += dt;
      const p1 = this.players[0], p2 = this.players[1];
      p1.state = 'idle'; p2.state = 'idle';
      p1.facing = p1.attackDir;
      p2.facing = -1;
      // slow sway / warmup
      p2.x = 1042 + Math.sin(this.attractT * .5) * 14;
      p1.x = 592 + Math.cos(this.attractT * .4) * 10;
      p1.hasBall = true;
      this.ball.state = 'held';
      this.ball.owner = p1;
      p1.dribblePhase = (p1.dribblePhase + dt * 1.7) % 1;
      const k = Math.abs(Math.sin(p1.dribblePhase * Math.PI));
      this.ball.x = p1.x + 40;
      this.ball.y = C.FLOOR_Y - 28 - k * 84;
      p1.ballAnim = { x: this.ball.x, y: this.ball.y };
      this.ball.rot += dt * 2;
      for (const p of this.players){
        p.stateT += dt;
        p.moveAmt = 0;
        p.z = 0;
      }
      this.updateHoopAnim(dt);
    },

    updateHoopAnim(dt){
      for (const h of this.hoops){
        h.netKick = Math.max(0, h.netKick - dt * 2.2);
        h.rimFlash = Math.max(0, h.rimFlash - dt * 2.5);
        h.netSide *= (1 - dt * 2);
      }
    },

    updatePlayers(dt, allowInput){
      for (const p of this.players){
        p.stateT += dt;
        p.stealCd = Math.max(0, p.stealCd - dt);
        p.blockT = Math.max(0, p.blockT - dt);
        p.stumbleT = Math.max(0, p.stumbleT - dt);
        p.lockT = Math.max(0, p.lockT - dt);
        p.landT = Math.max(0, p.landT - dt);
        p.celebrate = Math.max(0, p.celebrate - dt);
        p.pickupLock = Math.max(0, p.pickupLock - dt);
        p.graceT = Math.max(0, p.graceT - dt);
        p.airPop = Math.max(0, p.airPop - dt * 2.6);

        /* ---- AIR METER burn --------------------------------------------
           The boost only spends itself on live game clock. A score, a
           quarter break or a paused game freezes the bar exactly where it
           is, so a 15 second boost is 15 seconds of actual basketball. */
        if (p.onFire){
          if (this.mode === 'match' && this.phase === 'live' && !this.paused){
            p.fireT = Math.max(0, p.fireT - dt);
            p.air = p.fireT / C.FIRE_TIME;
            if (p.fireT <= 0) this.extinguish(p);
          }
        } else {
          p.air = U.clamp(p.air, 0, 1);
        }

        // A whiffed steal briefly locks the keyboard (no input accepted) and
        // plays a snatch/recovery animation — no dazed stun visuals.
        const canAct = allowInput && !p.stumbleT && !p.landT && !p.dunk && !p.lockT;

        // input
        const L = p.idx === 0;
        const kLeft = L ? 'KeyA' : 'ArrowLeft';
        const kRight = L ? 'KeyD' : 'ArrowRight';
        const kJump = L ? 'KeyW' : 'ArrowUp';
        const kAct = L ? 'KeyF' : 'KeyL';
        const isAI = !!p.isAI && this.mode === 'match';
        if (isAI) this.updateAIBrain(p, dt, canAct && allowInput);

        let dir = 0;
        if (canAct && this.mode === 'match'){
          if (isAI){
            dir = p.ai ? p.ai.dir : 0;
          } else {
            if (this.down(kLeft)) dir -= 1;
            if (this.down(kRight)) dir += 1;
          }
        }

        if (allowInput){
          if (isAI){
            if (p.ai && p.ai.jump && p.grounded && canAct){ this.jump(p); p.ai.jump = false; }
            if (p.ai && p.ai.act && canAct){ p.ai.act = false; this.action(p); }
          } else {
            if (this.hit(kJump) && p.grounded && canAct) this.jump(p);
            if (this.hit(kAct) && canAct) this.action(p);
          }
        }

        // movement: SPEED stat drives court velocity with a big, readable gap
        // between burners (spd 99) and big men (spd 70). Court position is
        // irrelevant — the only situational cost is possession: whoever holds
        // the ball carries an extra body and moves visibly slower.
        const maxSpd = (150 + p.data.attrs.spd * 3.1) *
                       (p.hasBall ? 0.90 : 1) * (p.onFire ? C.FIRE_SPEED : 1) *
                       (isAI ? this.aiCfg().speed : 1);
        const accel = p.grounded ? (2200 + p.data.attrs.spd * 4.5) : 1200;
        if (p.dunk){
          this.updateDunk(p, dt);
        } else {
          if (dir !== 0) p.vx += dir * accel * dt;
          else p.vx *= Math.exp(-(p.grounded ? 11 : 2.2) * dt);
          p.vx = U.clamp(p.vx, -maxSpd, maxSpd);
          if (Math.abs(p.vx) > maxSpd && dir === 0) p.vx = U.sign(p.vx) * maxSpd;
          p.x += p.vx * dt;
          p.x = U.clamp(p.x, C.COURT_L + 36, C.COURT_R - 36);

          // jump physics: POWER stat drives vertical elevation
          if (!p.grounded){
            p.z += p.vz * dt;
            p.vz -= C.GRAVITY * dt;
            if (p.z <= 0){
              p.z = 0; p.vz = 0; p.grounded = true;
              p.landT = .12;
              AB.Audio.land(this.pan(p.x), .8);
              this.burst(p.x, C.FLOOR_Y - 2, '#caa173', 5, 'dust', 90);
              if (p.hasBall) p.state = 'idle';
            }
          }
        }

        // facing
        if (p.dunk && p.dunk.t > 0){
          p.facing = p.attackDir;
        } else if (p.hasBall && Math.abs(p.vx) < 45){
          p.facing = p.attackDir;
        } else if (Math.abs(p.vx) > 40){
          p.facing = U.sign(p.vx);
        } else if (!p.hasBall && this.ball && this.ball.state !== 'held'){
          p.facing = this.ball.x >= p.x ? 1 : -1;
        }

        // run animation
        p.moveAmt = U.clamp(Math.abs(p.vx) / 330, 0, 1);
        if (p.grounded && Math.abs(p.vx) > 26){
          p.runPhase += dt * (7.4 + p.moveAmt * 6.4) * U.sign(p.vx || 1);
          p.runDust += dt * (7 + p.moveAmt * 6);
          if (p.runDust > 1){
            p.runDust = 0;
            if (p.moveAmt > .5) this.particles.push({
              kind: 'dust', x: p.x - U.sign(p.vx) * 14, y: C.FLOOR_Y - 2,
              vx: U.rand(-30, -90) * U.sign(p.vx || 1), vy: U.rand(-10, -40),
              life: .5, t: 0, color: '#b98a58', size: U.rand(5, 2), rot: 0, spin: 0, grav: 40
            });
          }
        }

        // state
        if (p.dunk) {
          // handled by updateDunk
        } else if (p.state === 'winner_celebrate') {
          // winner celebration pose
        } else if (p.state === 'loser_crying') {
          // loser crying pose: emit tear particles
          if (Math.random() < dt * 9) {
            this.particles.push({
              kind: 'tear',
              x: p.x + (Math.random() < 0.5 ? -8 : 8),
              y: C.FLOOR_Y - p.z - this.playerH(p) * 0.76,
              vx: U.rand(-12, 12),
              vy: U.rand(30, 90),
              life: 0.7,
              t: 0,
              color: '#5cd5f8',
              size: U.rand(3.5, 2),
              rot: 0,
              spin: 0,
              grav: 190
            });
          }
        } else if (p.celebrate > 0) {
          p.state = 'celebrate';
        } else if (p.stumbleT > 0) {
          // Physical recoil (e.g. blocked dunk) — pose only, no dizzy stars.
          p.state = 'stumble';
        } else if (p.state === 'release' && p.stateT < .34) {
          p.state = 'release';
        } else if (p.state === 'steal' && (p.stateT < .42 || p.lockT > 0)) {
          p.state = 'steal';
        } else if (!p.grounded) {
          p.state = (p.hasBall && !p.dunk) ? 'jump' : 'block';
        } else if (p.landT > 0) {
          p.state = 'land';
        } else if (Math.abs(p.vx) > 26) {
          p.state = 'run';
        } else {
          p.state = 'idle';
        }

        // fire particles
        if (p.onFire && Math.random() < dt * 16){
          this.particles.push({ kind:'fire', x: p.x + U.rand(-18,18), y: C.FLOOR_Y - p.z - U.rand(10, 90), vx: U.rand(-10,10), vy: -U.rand(40,110), life: .55, t: 0, color: Math.random() < .5 ? '#ff8a2a' : '#ffc247', size: U.rand(7,3), rot: 0, spin: 0, grav: -50 });
        }
      }

      // NOTE: Physical body-blocking collision removed so players glide smoothly past each other!

      // dribble sound
      for (const p of this.players){
        if (p.hasBall && p.state !== 'dunk' && p.state !== 'release'){
          const prev = p.dribblePhase;
          p.dribblePhase = (p.dribblePhase + dt * (1.65 + p.moveAmt * 1.5)) % 1;
          if (p.dribblePhase < prev){
            AB.Audio.dribble(p.moveAmt > .5 ? 1 : .6, this.pan(p.x));
          }
        } else if (p.hasBall) {
          p.dribblePhase = (p.dribblePhase + dt * .8) % 1;
        }
      }
    },

    pan(x){ return U.clamp((x / C.W - .5) * 1.5, -.85, .85); },

    /* ============================================================
       AI OPPONENT
       Three real profiles. Nothing is faked behind the scenes: the CPU
       uses the exact same movement, shooting, steal, dunk, block and
       jump-shot rules as a human, and the level only changes how fast
       it reads the play, how well it spaces the floor and how wisely
       it picks its moments.
       ============================================================ */
    AI_LEVELS: {
      easy: {
        label: 'EASY',
        react: .30,          // still the slowest read, but no pushover
        speed: .92,          // court speed multiplier
        standoff: 165,       // sags off the ball on defence
        shootRange: 470,     // will hoist from deep
        openGap: 110,
        dunkBias: .34,
        forcedShot: .34,
        pullUp: .18,
        useJumper: true,
        steal: .28,
        stealGap: 1.7,
        block: .26,
        lead: .08,
        mistakes: .07
      },
      medium: {
        label: 'MEDIUM',
        react: .13,
        speed: 1.0,
        standoff: 110,
        shootRange: 350,
        openGap: 125,
        dunkBias: .50,
        forcedShot: .20,
        pullUp: .45,
        useJumper: true,
        steal: .56,
        stealGap: 1.15,
        block: .52,
        lead: .15,
        mistakes: .02
      },
      hard: {
        label: 'HARD',
        react: .06,          // reads the play almost every frame
        speed: 1.05,
        standoff: 82,        // lives on your hip, goal-side
        shootRange: 280,
        openGap: 150,
        dunkBias: .62,
        forcedShot: .14,
        pullUp: .65,
        useJumper: true,
        steal: .60,
        stealGap: .9,
        block: .74,
        lead: .24,
        mistakes: .006
      }
    },

    aiCfg(){ return this.AI_LEVELS[this.difficulty] || this.AI_LEVELS.medium; },

    setupAI(p){
      p.isAI = true;
      p.ai = {
        t: .18, dir: 0, jump: false, act: false,
        pendingShot: 0, stealCd: .5, jumpCd: .4, lapse: 0, seed: Math.random() * 6.28
      };
    },

    updateAIBrain(p, dt, canAct){
      const ai = p.ai;
      if (!ai) return;
      const cfg = this.aiCfg();
      const b = this.ball;
      const opp = this.opponent(p);
      ai.stealCd = Math.max(0, ai.stealCd - dt);
      ai.jumpCd = Math.max(0, (ai.jumpCd || 0) - dt);
      ai.pendingShot = Math.max(0, ai.pendingShot - dt);

      // A rise-and-fire is queued by jumping, then released once airborne.
      if (ai.pendingShot > 0 && !p.grounded && p.hasBall){
        ai.act = true;
        ai.pendingShot = 0;
      }


      ai.t += dt;
      if (!canAct){ ai.dir = 0; return; }
      if (ai.t < cfg.react) return;
      ai.t = 0;
      ai.jump = false;

      const atkRim = this.ownRim(p);
      const defRim = p.attackDir > 0 ? C.RIM_L : C.RIM_R;
      const oppDist = Math.abs(opp.x - p.x);
      const dist = Math.abs(p.x - atkRim);
      const dunkR = this.dunkDist(p);
      const handler = this.players.find(q => q.hasBall);

      // hesitation / spacing out
      if (ai.lapse > 0){ ai.lapse--; ai.dir = 0; return; }
      if (Math.random() < cfg.mistakes){ ai.lapse = 1; ai.dir = 0; return; }

      // ---- a shot is in the air: contest it or crash the glass
      if (b && b.state === 'shot' && b.shooter && b.shooter !== p){
        if (b.life < .30 && oppDist < 160 && p.grounded && Math.random() < cfg.block){
          ai.dir = U.sign(b.x - p.x);
          ai.jump = true;
          return;
        }
        const targetRim = b.x > 800 ? C.RIM_R : C.RIM_L;
        const spot = targetRim - U.sign(targetRim - p.x) * 62;
        ai.dir = Math.abs(spot - p.x) > 16 ? U.sign(spot - p.x) : 0;
        if (p.grounded && Math.abs(b.x - p.x) < 82 && b.y > C.RIM_Y + 60 && Math.random() < cfg.block) ai.jump = true;
        return;
      }

      // ---- offense
      if (p.hasBall){
        const open = oppDist > cfg.openGap;
        const canDunk = p.grounded && dist < dunkR * .92;
        if (canDunk && (open || Math.random() < cfg.dunkBias)){
          ai.act = true;
          ai.dir = 0;
          return;
        }
        const shootNow = dist < cfg.shootRange && (open || Math.random() < cfg.forcedShot);
        if (shootNow && dist > dunkR * .88){
          if (cfg.useJumper && oppDist < 155 && p.grounded && Math.random() < cfg.pullUp){
            ai.jump = true;          // rise first
            ai.pendingShot = .55;    // release in the air
          } else {
            ai.act = true;
          }
          ai.dir = 0;
          return;
        }
        const launch = atkRim - p.attackDir * Math.max(64, dunkR * .55);
        const diff = launch - p.x;
        ai.dir = Math.abs(diff) < 14 ? 0 : U.sign(diff);
        if (oppDist < 74 && ai.dir === 0) ai.dir = -U.sign(opp.x - p.x);
        return;
      }

      // ---- loose ball: chase it
      if (!handler){
        const px = U.clamp(b.x + (b.vx || 0) * cfg.lead, C.COURT_L + 36, C.COURT_R - 36);
        const diff = px - p.x;
        ai.dir = Math.abs(diff) > 14 ? U.sign(diff) : 0;
        if (p.grounded && Math.abs(b.x - p.x) < 78 && b.y < C.FLOOR_Y - 120 && Math.random() < .6) ai.jump = true;
        return;
      }

      // ---- on-ball defence
      if (handler === p) return;
      const toRim = U.sign(defRim - handler.x);
      let standoff = cfg.standoff;
      // elite defenders crowd the driver once he turns the corner
      if (cfg.steal > .8) standoff = Math.abs(handler.x - defRim) < 300 ? 62 : 96;
      const standX = U.clamp(handler.x + toRim * standoff, C.COURT_L + 40, C.COURT_R - 40);
      const diff = standX - p.x;
      ai.dir = Math.abs(diff) > 14 ? U.sign(diff) : 0;
      const gap = Math.abs(handler.x - p.x);

      // One committed contest per window: a good defender picks his moment
      // instead of jumping every frame (which would be an automatic block).
      const dunking = handler.dunk && handler.dunk.t > handler.dunk.dur * .18;
      const shooting = handler.state === 'release' || (!handler.grounded && handler.hasBall);
      if ((dunking || shooting) && gap < 110 && p.grounded && ai.jumpCd <= 0){
        ai.jumpCd = .6;
        if (Math.random() < cfg.block){
          ai.dir = U.sign(handler.x - p.x);
          ai.jump = true;
          return;
        }
      }

      // On-ball pressure. A clean steal is deterministic in this game, so the
      // AI must pick its spots: it only rakes when the ball is actually
      // exposed — a gathered shot, a dunk wind-up, or a dribble driven into
      // its chest. That keeps it a defender, not a vacuum cleaner.
      if (ai.stealCd <= 0 && gap < 92){
        const exposed = (handler.charging ? .55 : 0) +
                        (handler.state === 'dunk' ? .80 : 0) +
                        (handler.state === 'release' ? .35 : 0) +
                        ((handler.vx || 0) * U.sign(p.x - handler.x) > 60 ? .18 : 0);
        if (exposed > 0 && Math.random() < cfg.steal * exposed) ai.act = true;
        ai.stealCd = cfg.stealGap;
      }
    },

    /* ============================================================
       air meter
       ============================================================ */
    addAir(p, amt, why){
      if (!p || p.onFire) return;
      const before = p.air;
      p.air = U.clamp(p.air + amt, 0, 1);
      p.airPop = 1;
      if (p.air > before && p.air > .001 && p.air < 1){
        // tiny charge tick so the bar feels alive without spamming the court
        AB.Audio.tick();
      }
      if (p.air >= 1) this.ignite(p);
    },

    ignite(p){
      p.air = 1;
      p.onFire = true;
      p.fireT = C.FIRE_TIME;
      p.airPop = 1;
      const col = p.idx === 0 ? C.P1_COLOR : C.P2_COLOR;
      this.popup('AIR FULL!', p.x, C.FLOOR_Y - p.z - 300, '#ffd166', 30, 1.5);
      this.popup('ON FIRE!', p.x, C.FLOOR_Y - p.z - 254, '#ff9a2e', 40, 1.8);
      this.burst(p.x, C.FLOOR_Y - p.z - 120, '#ff8a2a', 30, 'spark', 300);
      this.burst(p.x, C.FLOOR_Y - p.z - 100, '#ffd27a', 20, 'fire', 160);
      this.doFlash(.42);
      this.addShake(9);
      this.crowdLevel = 1;
      AB.Audio.fire();
      AB.Audio.roar(.85, this.pan(p.x));
    },

    extinguish(p){
      p.onFire = false;
      p.fireT = 0;
      p.air = 0;
      p.airPop = 0;
      this.popup('BOOST SPENT', p.x, C.FLOOR_Y - p.z - 240, '#9fb0c6', 22, 1.1);
      this.burst(p.x, C.FLOOR_Y - p.z - 120, '#8e9aae', 10, 'dust', 130);
    },

    jump(p){
      // POWER drives vertical elevation — strong players get a clearly higher
      // lift than small guards.
      const jh = (78 + p.data.attrs.pwr * 1.05) * (p.onFire ? 1.05 : 1);
      p.vz = Math.sqrt(2 * C.GRAVITY * jh);
      p.z = Math.max(1, p.z);
      p.grounded = false;
      p.landT = 0;
      AB.Audio.jump(this.pan(p.x));
      p.stateT = 0;
      p.state = (p.hasBall && !p.dunk) ? 'jump' : 'block';
      p.blockT = p.hasBall ? 0 : 0.42;
      this.burst(p.x, C.FLOOR_Y - 1, '#c9a274', 5, 'dust', 70);
    },

    dunkDist(p){
      // DUNK rating decides how far out a player can take off. Elite dunkers
      // (dnk 99) get a huge launch radius; guards have to get much closer.
      return C.DUNK_DIST * (0.45 + (p.data.attrs.dnk / 100) * 0.95);
    },

    action(p){
      if (p.stumbleT > 0 || p.landT > 0 || p.lockT > 0) return;
      if (p.hasBall){
        if (p.dunk) return;
        // Check dunk range: if grounded and near rim
        if (p.grounded && this.distToRim(p) < this.dunkDist(p)){
          this.startDunk(p);
        } else {
          // Direct shot! (in mid-air gives jump shot boost)
          this.directShoot(p, !p.grounded);
        }
        return;
      }

      // Defender action without ball:
      if (!p.grounded){
        // In mid-air: block attempt
        p.blockT = 0.45;
        p.state = 'block';
        AB.Audio.jump(this.pan(p.x));
        return;
      }
      // On ground: deterministic steal attempt (distance + DEF reach).
      this.trySteal(p);
    },

    cancelCharge(p){
      p.charging = false;
      if (p.state === 'charge') p.state = 'idle';
    },

    /* Direct shooting mechanism — no timing hold! */
    directShoot(p, isJumpShot){
      if (!p.hasBall) return;
      const rimX = this.ownRim(p);
      // Score value is decided by where the BALL leaves the hand, not by the
      // player's body position (they can drift during the release animation).
      const releaseX = this.ball ? this.ball.x : p.x + p.facing * 40;
      const dist = Math.abs(releaseX - rimX);
      const three = dist > C.THREE_DIST;
      const underRim = dist < 84;
      const a = p.data.attrs;

      // ---- shooting profile ------------------------------------------------
      // Each athlete's SHT rating defines a real shot profile. A high rating
      // means the attempt is almost always on line (rim/backboard) and drops
      // at a high rate; a low rating bricks more and airballs more.
      const shtN = U.clamp(a.sht / 100, 0, 1);
      // baseline chance the shot is good, before range / contest / elevation
      const makeBase = 0.09 + 0.71 * Math.pow(shtN, 2.0);

      // Range: inside ~120px is a layup, mid-range costs a little, deep shots
      // fall off sharply. Range hurts the make, but never turns it into a
      // wild airball — that is decided separately below.
      const d0 = Math.max(0, dist - 120);
      const rangeK = U.clamp(1 - Math.pow(d0 / 720, 1.15) * 0.92, 0.08, 1);

      // Defender contest (distance, verticality, block attempt, DEF rating).
      let contest = this.contestFactor(p);
      if (isJumpShot){
        // Elevating over the contest helps a lot.
        contest = 1 - (1 - contest) * 0.55;
      }
      const contestK = 0.45 + 0.55 * contest;

      // A jump shot is a flat +15% accuracy boost — always a gain, never a
      // penalty. Fire mode and clutch add a little on top.
      const jumpBoost = isJumpShot ? 1.15 : 1;
      const clutch = ((this.quarter >= 4) && this.clock < 20) ? ((a.pwr / 100) * 0.05) : 0;
      // Fire is absolute: while the air boost burns, every attempt drops.
      const acc = p.onFire ? 1 : U.clamp(makeBase * rangeK * contestK * jumpBoost + clutch, 0.02, 0.95);

      p.state = 'release';
      p.stateT = 0;
      p.landT = 0;
      p.blockT = 0;
      p.stats.fga++;
      const points = three ? 3 : 2;

      /* ---- shot outcome ------------------------------------------------
         The accuracy roll decides make vs miss. Makes can swish, rattle in
         off the iron, or bank in. Misses are almost always live iron/glass
         (rim, backboard, glass-then-rim) and only rarely a true airball —
         bad shooters airball noticeably more than snipers. */
      const isMake = p.onFire ? true : (Math.random() < acc);
      const courtSide = -p.attackDir;   // from the rim toward open court
      const boardSide = p.attackDir;    // from the rim toward the backboard
      let outcome, ex = 0, airball = false;

      if (isMake){
        const r = Math.random();
        outcome = r < .64 ? 'swish' : (r < .86 ? 'rim_in' : 'bank_in');
      } else {
        // Airball odds: much rarer for elite shooters, a little higher from
        // deep and for low-SHT players.
        const airChance = U.clamp(0.035 + (1 - shtN) * 0.13 + (dist > 420 ? 0.03 : 0), 0.02, 0.20);
        const r = Math.random();
        if (r < airChance) outcome = 'airball';
        else if (r < airChance + 0.42) outcome = 'rim_out';
        else if (r < airChance + 0.74) outcome = 'bank_out';
        else outcome = 'bank_rim_out';
      }

      if (outcome === 'swish')          ex = U.rand(-7, 7);
      else if (outcome === 'rim_in')    ex = courtSide * (C.RIM_HALF - 6);
      else if (outcome === 'rim_out')   ex = courtSide * (C.RIM_HALF + 7);
      else if (outcome === 'bank_in')   ex = boardSide * (C.RIM_HALF + 20);
      else if (outcome === 'bank_out' || outcome === 'bank_rim_out') ex = boardSide * (C.RIM_HALF + 26);
      else if (outcome === 'airball'){  ex = courtSide * U.rand(80, 140); airball = true; }

      const et = (Math.random() - 0.5) * 0.05;
      const handX = releaseX;
      const handY = C.FLOOR_Y - p.z - 1.22 * this.playerH(p);
      const tx = rimX + ex;
      const boardShot = outcome === 'bank_in' || outcome === 'bank_out' || outcome === 'bank_rim_out';
      const ty = boardShot ? C.RIM_Y - U.rand(58, 96)
               : airball ? C.RIM_Y + U.rand(70, 120)
               : C.RIM_Y - 5;
      // Bank shots get a little extra hang time so they clear the front iron.
      // Close shots also get a taller arc so the ball rises over the rim
      // instead of clipping the front iron on the way up.
      const closeArc = U.clamp(1 - dist / 210, 0, 1);
      const flight = U.clamp((underRim ? 0.92 : 0.74) + dist / 1550 + closeArc * 0.13, 0.78, 1.3) + et + (boardShot ? .05 : 0);

      const b = this.ball;
      b.state = 'shot';
      b.owner = null;
      p.hasBall = false;
      b.shooter = p;
      b.points = points;
      b.intendedMake = isMake;
      b.outcome = outcome;
      b.airball = airball;
      b.airballShown = false;
      b.rattledOut = false;
      b.missLabel = null;
      b.scoreable = isMake;
      b.catchable = false;
      b.blocked = false;
      b.hitRim = false;
      b.trail = [];
      b.releasedClock = this.clock;
      b.buzzer = false;
      b.shotDist = dist;
      b.shotAcc = acc;
      b.shotZ = p.z;
      b.jumpShot = !!isJumpShot;
      b.x = handX; b.y = handY;

      const dragK = (1 - Math.exp(-.16 * flight)) / .16;
      b.vx = (tx - handX) / dragK;
      b.vy = (ty - handY - .5 * C.GRAVITY * flight * flight) / flight;
      b.spin = -U.sign(b.vx) * 9;
      b.life = 0;
      b.flash = isJumpShot ? 2 : 1;

      if (p.onFire){
        this.popup('ON FIRE!', p.x, C.FLOOR_Y - p.z - 250, '#ffb03a', 28, 1.1);
        this.burst(handX, handY, '#ff8a2a', 14, 'fire', 150);
      }
      AB.Audio.jump(this.pan(p.x));
      this.burst(handX, handY, '#ffcf85', isJumpShot ? 10 : 6, 'spark', 150);
    },

    contestFactor(shooter){
      const d = this.opponent(shooter);
      const dx = Math.abs(d.x - shooter.x);
      if (dx > 140) return 1;
      let c = 1 - (1 - U.clamp(dx / 140, 0, 1)) * 0.28;
      if (dx < 90) c -= 0.14;
      if (d.z > 20) c -= 0.10 * U.clamp(d.z / 140, 0.25, 1);
      if (d.blockT > 0) c -= 0.08;
      c -= (d.data.attrs.def / 100) * 0.10;
      return U.clamp(c, 0.50, 1.0);
    },

    /* ---------------- deterministic steal (distance + DEF reach) ---------------- */
    trySteal(def){
      if (def.stealCd > 0 || def.stumbleT > 0 || def.lockT > 0) return;
      def.stealCd = 0.42;
      def.state = 'steal';
      def.stateT = 0;
      def.vx = 0;

      const b = this.ball;
      const H = this.playerH(def);
      const handX = def.x + def.facing * .18 * H;
      const handY = C.FLOOR_Y - def.z - 1.02 * H;

      // Who has the ball? A live shot still belongs to the shooter for a beat,
      // and a dunk that is just taking off still belongs to the dunker, so
      // raking at them works until the ball is genuinely out of reach.
      let off = this.players.find(p => p.hasBall);
      let stripBall = null;                 // shot to rake out of the air
      if (b && b.owner !== def){
        if (!off && b.state === 'dunk' && b.owner && b.owner.dunk && b.owner.dunk.t < b.owner.dunk.dur * .60){
          off = b.owner;
        } else if (!off && b.state === 'shot' && b.shooter && b.shooter !== def && b.life < .34){
          off = b.shooter;
          stripBall = b;
        }
      }

      // DEFENSE sets a real reach. There is no probability roll: the strip
      // connects only when the handler is genuinely within arm's length.
      const reach = 58 + def.data.attrs.def * 0.55;  // DEF 50 ≈ 85px, DEF 99 ≈ 112px
      const gap = off ? Math.abs(off.x - def.x) : Infinity;
      const dz = off ? Math.abs((off.z || 0) - (def.z || 0)) : Infinity;
      // A walked-in shot leaves the hand at release — the hand has to be on it.
      const handOk = !stripBall || U.dist(stripBall.x, stripBall.y, handX, handY) <= 118;

      // A dunk is fair game right up until the slam, and a shooter can be
      // stuffed while airborne — that is why the vertical window is generous.
      const dunkStrip = !!off && off.state === 'dunk' && !!off.dunk && off.dunk.t < off.dunk.dur * .60;
      const vertOK = dz <= (dunkStrip || stripBall ? 190 : 150);

      const connect = !!off && off !== def && gap <= reach && vertOK &&
                      handOk && (off.graceT <= 0 || dunkStrip) &&
                      (off.state !== 'dunk' || dunkStrip);

      if (connect){
        const away = U.sign(off.x - def.x) || def.facing;

        // A dunk stripped on the way up dies right there.
        if (off.dunk){
          off.dunk = null;
          off.grounded = false;
          off.vz = -30;
        }

        // Handler loses the ball and is nudged off balance for a beat, but
        // keeps full control of their keyboard.
        off.hasBall = false;
        off.streak = 0;
        off.charging = false;
        off.chargeT = 0;
        off.pickupLock = 0.55;
        off.vx = away * 120;
        off.state = 'idle';
        off.stateT = 0;

        b.state = 'held';
        b.owner = def;
        b.lastTouch = def;
        b.catchable = false;
        b.scoreable = false;
        b.shooter = null;
        if (b.trail) b.trail.length = 0;
        b.vx = 0; b.vy = 0;

        def.hasBall = true;
        def.charging = false;
        def.chargeT = 0;
        def.stumbleT = 0;
        def.landT = 0;
        def.graceT = 0.45;
        def.dribblePhase = 0;
        def.pickupLock = 0;
        def.state = 'steal';
        def.stateT = 0;

        AB.Audio.steal(this.pan(def.x));
        this.popup('STRIPPED!', off.x, C.FLOOR_Y - 190, '#9fe8ff', 28, 1.1);
        this.addShake(5);
        this.crowdLevel = Math.min(1, this.crowdLevel + 0.3);
        AB.Audio.roar(0.35);
        def.stats.steals++;
        // A clean strip is a real air-meter play.
        this.addAir(def, C.AIR_STEAL, 'STEAL');
        this.burst(off.x + away * 12, C.FLOOR_Y - 110, '#ffffff', 8, 'spark', 200);
      } else {
        // Whiff: the reach came up empty. Lock the keyboard for 0.8s while
        // the snatch animation recovers — no dazed stun pose or stars.
        def.lockT = 0.8;
        def.vx = 0;
        def.state = 'steal';
        def.stateT = 0;
        const why = (!off || off === def) ? 'NOTHING THERE!'
                  : (gap > reach ? 'OUT OF REACH!' : (!vertOK || !handOk ? 'TOO HIGH!' : 'HELD ON!'));
        this.popup(why, def.x, C.FLOOR_Y - def.z - 200, '#ffb08a', 22, 1.0);
        AB.Audio.land(this.pan(def.x), 0.5);
      }
    },

    /* ---------------- epic upgraded dunk ---------------- */
    startDunk(p){
      if (!p.hasBall) return;
      const rimX = this.ownRim(p);
      p.stats.fga++;
      const dnk = p.data.attrs.dnk;
      const pwr = p.data.attrs.pwr;
      const peak = 210 + (dnk / 100) * 45;
      p.dunk = {
        t: 0,
        dur: 1.15,
        sx: p.x, sz: p.z,
        tx: U.clamp(rimX - p.attackDir * 64, C.COURT_L + 50, C.COURT_R - 50),
        peak: peak,
        scored: false,
        blocked: false,
        slam: false,
        style: dnk > 95 ? (pwr > 95 ? 'power_shatter' : 'tomahawk') : (dnk > 85 ? 'one_hand_slam' : 'layup_dunk')
      };
      p.state = 'dunk';
      p.stateT = 0;
      p.graceT = 2.0;
      const b = this.ball;
      b.state = 'dunk';
      b.owner = p;
      b.shooter = p;
      b.points = 2;
      b.catchable = false;
      b.scoreable = false;
      b.blocked = false;
      AB.Audio.jump(this.pan(p.x));
      this.crowdLevel = Math.min(1, this.crowdLevel + 0.35);
      this.popup('DUNK TAKE OFF!', p.x, C.FLOOR_Y - 240, p.idx === 0 ? C.P1_COLOR : C.P2_COLOR, 32, 1.0);
      this.burst(p.x, C.FLOOR_Y - 4, '#c9a274', 10, 'dust', 140);
    },

    updateDunk(p, dt){
      const d = p.dunk;
      d.t += dt;
      const k = U.clamp(d.t / d.dur, 0, 1);
      // Enhanced 5-phase trajectory:
      // 0 to 0.18: explosive crouch & launch
      // 0.18 to 0.60: soaring apex flight toward rim with ball cocked back
      // 0.60 to 0.74: thunderous slam down through the net
      // 0.74 to 0.88: rim hang with leg swing momentum
      // 0.88 to 1.0: drop and landing absorption
      let z = 0;
      if (k < .18){
        z = U.easeInCubic(k / .18) * 25;
      } else if (k < .60){
        z = 25 + U.easeOutCubic((k - .18) / .42) * (d.peak - 25);
      } else if (k < .74){
        z = d.peak - U.easeInCubic((k - .60) / .14) * 28;
      } else if (k < .88){
        z = d.peak - 28 + Math.sin((k - .74) / .14 * Math.PI) * 5;
      } else {
        z = U.lerp(d.peak - 28, 0, U.easeInCubic((k - .88) / .12));
      }
      p.z = Math.max(0, z);

      const xk = U.clamp((k - .10) / .52, 0, 1);
      p.x = U.lerp(d.sx, d.tx, U.easeOutCubic(xk));
      p.grounded = p.z <= 0 && k > .95;
      p.vz = 0;

      // Ball tracking during dunk
      const b = this.ball;
      b.state = 'dunk';
      b.owner = p;
      const H = this.playerH(p);
      if (k < .60){
        // cocked back over head
        b.x = p.x - p.attackDir * 18 + (k > .3 ? p.attackDir * 32 * ((k - .3) / .3) : 0);
        b.y = C.FLOOR_Y - p.z - 1.25 * H;
      } else if (k < .74){
        // slammed through the net
        b.x = p.x + p.attackDir * 34;
        b.y = C.RIM_Y + 18 + (k - .60) / .14 * 24;
      } else {
        if (b.owner === p){
          b.owner = null;
          b.state = 'loose';
          b.catchable = true;
          b.vx = p.attackDir * 40;
          b.vy = 180;
        }
      }

      // Block window
      if (!d.blocked && k > .18 && k < .58){
        const def = this.opponent(p);
        if (def.blockT > 0 && def.z > 35 && Math.abs(def.x - p.x) < 150){
          const blockChance = (def.data.attrs.def - p.data.attrs.dnk * 0.5) / 100;
          if (Math.random() < Math.max(0.1, blockChance)){
            d.blocked = true;
            p.dunk = null;
            p.state = 'stumble'; p.stateT = 0;
            p.stumbleT = .6;
            p.z = Math.max(p.z, 60);
            p.vz = -80;
            b.state = 'loose';
            b.owner = null;
            b.catchable = true;
            b.scoreable = false;
            b.shooter = null;
            b.x = p.x - p.attackDir * 20;
            b.y = C.FLOOR_Y - p.z - 140;
            b.vx = -p.attackDir * 260;
            b.vy = -260;
            p.hasBall = false;
            def.stats.blocks++;
            this.addShake(18);
            this.doFlash(.5);
            this.popup('STUFFED!', p.x, C.FLOOR_Y - 300, '#ff6b4a', 42, 1.4);
            AB.Audio.block(this.pan(def.x));
            AB.Audio.roar(.95);
            this.crowdLevel = 1;
            this.burst(b.x, b.y, '#ffd27a', 26, 'spark', 420);
            return;
          }
        }
      }

      // Slam moment
      if (!d.blocked && k >= .60 && !d.slam){
        d.slam = true;
        const rimIdx = p.attackDir > 0 ? 1 : 0;
        this.hoops[rimIdx].netKick = 2.2;
        this.hoops[rimIdx].netSide = p.attackDir * 1.5;
        this.hoops[rimIdx].rimFlash = 1.2;
        this.addShake(22);
        this.doFlash(.6);
        AB.Audio.swish(this.pan(p.x));
        AB.Audio.dribble(1.5, this.pan(p.x));
        AB.Audio.roar(1.0, this.pan(p.x));
        this.scoreBasket(p, 2, true, rimIdx);
      }

      if (k >= 1){
        p.dunk = null;
        p.state = 'land';
        p.stateT = 0;
        p.z = 0; p.grounded = true; p.vz = 0;
        p.landT = .2;
        p.hasBall = false;
        AB.Audio.land(this.pan(p.x), 1.4);
        this.burst(p.x, C.FLOOR_Y - 2, '#c9a274', 8, 'dust', 100);
      }
    },

    /* ---------------- scoring with celebration ---------------- */
    scoreBasket(p, points, isDunk, rimIdx){
      const team = rimIdx === 0 ? 1 : 0;   // left rim -> P2, right rim -> P1
      const scorer = this.players[team];
      const shooter = p || scorer;
      this.score[team] += points;
      scorer.streak = (shooter === scorer) ? scorer.streak + 1 : 1;
      scorer.stats.pts += points;
      if (shooter === scorer){
        scorer.stats.fgm++;
        if (isDunk) scorer.stats.dunks++;
      }
      scorer.stats.bestStreak = Math.max(scorer.stats.bestStreak, scorer.streak);

      /* ---- air meter ------------------------------------------------
         Scoring charges your own air meter; getting scored on charges it
         noticeably more, so the player who is being beaten gets the boost
         sooner. The boost itself is started by addAir() once the bar is
         completely full. */
      const conceder = this.players[1 - team];
      this.addAir(scorer, C.AIR_SCORE, '+' + points);
      this.addAir(conceder, C.AIR_CONCEDED, 'CONCEDED');

      const rimX = rimIdx === 0 ? C.RIM_L : C.RIM_R;
      const col = team === 0 ? C.P1_COLOR : C.P2_COLOR;
      // A basket that drops after the clock hits zero is a buzzer beater.
      const buzzer = this.clock <= 0.001;
      this.doFlash(buzzer ? .85 : (isDunk ? .6 : .25));
      this.addShake(buzzer ? 26 : (isDunk ? 20 : 6));
      this.popup(`+${points}`, rimX, C.RIM_Y - 60, col, isDunk ? 54 : 42, 1.3);
      if (buzzer){
        this.triggerBuzzerBeater(rimX);
      } else {
        const words = isDunk ? ['MONSTER SLAM!', 'POSTERIZED!', 'SHATTERED!'] : (points === 3 ? ['SPLASH!', 'LIMITLESS!', 'FROM DOWNTOWN!'] : ['BUCKET!', 'TOO EASY!', 'AND ONE!']);
        this.popup(words[(Math.random() * words.length) | 0], rimX, C.RIM_Y - 115, '#ffffff', 24, 1.4);
      }
      this.burst(rimX, C.RIM_Y + 20, '#ffd27a', isDunk ? 32 : 16, 'spark', 380);
      AB.Audio.swish(this.pan(rimX));
      AB.Audio.roar(isDunk ? 1 : .65, this.pan(rimX));
      this.crowdLevel = Math.min(1, this.crowdLevel + (isDunk ? .7 : .4));
      this.slow = buzzer ? .55 : (isDunk ? .4 : 0);

      // Small score celebration for scorer!
      scorer.celebrate = 1.8;
      scorer.state = 'celebrate';
      scorer.stateT = 0;

      this.phase = 'dead';
      this.deadT = buzzer ? 3.1 : (isDunk ? 2.2 : 1.6);
      this.deadNext = buzzer ? (() => this.endQuarter()) : (() => this.placePossession(1 - team));
      this.ballFanfare(rimX);
    },

    /* Buzzer beater — the whole arena erupts. */
    triggerBuzzerBeater(rimX){
      this.buzzerBanner = 3.5;
      this.crowdLevel = 1;
      this.slow = Math.max(this.slow, .55);
      AB.Audio.fire();
      AB.Audio.roar(1, this.pan(rimX));
      this.popup('AT THE HORN!', rimX, C.RIM_Y - 150, '#ffffff', 30, 2.2);
      this.burst(rimX, C.RIM_Y + 12, '#ffd166', 44, 'spark', 620);
      this.burst(rimX, C.RIM_Y + 12, '#ffffff', 26, 'spark', 420);
      // confetti storm across the whole arena
      for (let i = 0; i < 90; i++){
        this.particles.push({
          kind: 'confetti',
          x: U.rand(-40, C.W + 40), y: U.rand(-320, -10),
          vx: U.rand(-90, 90), vy: U.rand(140, 340),
          life: U.rand(4.2, 2.6), t: 0,
          color: U.pick(['#ffd166', '#ff7a1a', '#37d9ff', '#ffffff', '#ff4d7e', '#7bffca']),
          size: U.rand(11, 5), rot: Math.random() * 6, spin: U.rand(9, -9), grav: 250
        });
      }
      // golden shockwave rings around the rim
      for (let i = 0; i < 3; i++){
        this.popup('✦', rimX + U.rand(-60, 60), C.RIM_Y + U.rand(-20, 30), '#ffe9a8', 34 + i * 10, 0.9 + i * .2);
      }
    },

    ballFanfare(rimX){
      // little confetti from the rim
      for (let i = 0; i < 18; i++){
        this.particles.push({
          kind: 'confetti',
          x: rimX + U.rand(-40, 40), y: C.RIM_Y + 30,
          vx: U.rand(-180, 180), vy: U.rand(-460, -160),
          life: U.rand(2.2, 1.2), t: 0,
          color: U.pick(['#ffd166', '#ff7a1a', '#37d9ff', '#ffffff', '#ff4d7e']),
          size: U.rand(8, 4), rot: Math.random() * 6, spin: U.rand(10, -10), grav: 520
        });
      }
    },

    /* ---------------- ball ---------------- */
    updateBall(dt, live){
      const b = this.ball;
      b.prevY = b.y;
      b.rot += b.spin * dt;

      if (b.state === 'held' || b.state === 'dunk'){
        const p = this.players.find(x => x.hasBall) || b.owner;
        if (!p) { b.state = 'loose'; b.catchable = true; return; }
        if (b.state === 'held' && p.charging){
          const ch = U.clamp(p.chargePower, 0, 1.15);
          const H = this.playerH(p);
          b.x = p.x + p.facing * .16 * H;
          b.y = C.FLOOR_Y - p.z - (.72 + .41 * U.clamp(ch, 0, 1)) * H;
          p.ballAnim = { x: b.x, y: b.y };
          b.vx = 0; b.vy = 0;
        } else if (b.state === 'held'){
          const H = this.playerH(p);
          const airborne = !p.grounded || p.z > 6 || p.state === 'jump' || p.state === 'block' || p.state === 'release';
          if (airborne){
            /* ball is gripped in the shooting hand — no dribble in the air */
            b.x = p.x + p.facing * .15 * H;
            b.y = C.FLOOR_Y - p.z - 1.03 * H;
          } else {
            const k = Math.abs(Math.sin(p.dribblePhase * Math.PI));
            b.x = p.x + p.facing * 40;
            b.y = C.FLOOR_Y - p.z - 28 - k * (86 - U.clamp(Math.abs(p.vx) * .05, 0, 14));
          }
          p.ballAnim = { x: b.x, y: b.y };
          b.vx = 0; b.vy = 0;
        }
        if (b.trail.length) b.trail.length = 0;
        return;
      }

      // physics
      b.vy += C.GRAVITY * dt;
      b.vx *= Math.exp(-.16 * dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life += dt;

      if (b.state === 'shot'){
        // block check
        if (b.life < .34){
          for (const d of this.players){
            if (d === b.shooter || d.blockT <= 0) continue;
            if (!d.data) continue;
            const hh = this.playerH(d);
            const hx = d.x + d.facing * 20;
            const hy = C.FLOOR_Y - d.z - (1.0 + (d.z > 20 ? .1 : 0)) * hh;
            if (U.dist(b.x, b.y, hx, hy) < 62 || U.dist(b.x, b.y, hx, hy - 30) < 56){
              this.blockShot(d, b);
              break;
            }
          }
        }
      }

      // rim collisions
      for (let s = 0; s < 2; s++){
        const rimX = s === 0 ? C.RIM_L : C.RIM_R;
        for (const side of [-1, 1]){
          const cx = rimX + side * (C.RIM_HALF - 3);
          const cy = C.RIM_Y;
          const dx = b.x - cx, dy = b.y - cy;
          const dist = Math.hypot(dx, dy);
          const rr = b.r + C.RIM_RADIUS;
          // A designed make rising through the cylinder from below must not be
          // swatted down by the front iron — let it pass and drop through.
          const risingMake = b.state === 'shot' && b.intendedMake && b.vy < 0 && b.y > C.RIM_Y - 2;
          if (dist < rr && dist > .01 && !risingMake){
            const nx = dx / dist, ny = dy / dist;
            b.x = cx + nx * rr;
            b.y = cy + ny * rr;
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0){
              b.vx -= 1.5 * vn * nx;
              b.vy -= 1.5 * vn * ny;
              b.vx *= .82; b.vy *= .82;
              b.spin += U.rand(-6, 6);
              b.hitRim = true;
              b.catchable = true;
              const hi = s === 0 ? 0 : 1;
              this.hoops[hi].rimFlash = 1;
              this.hoops[hi].netKick = Math.max(this.hoops[hi].netKick, .35);
              AB.Audio.rim(this.pan(cx));
              this.addShake(2.2);
              this.burst(cx, cy, '#ffb15a', 4, 'spark', 150);

              if (b.state === 'shot' && b.intendedMake){
                // A designed make rattles on the iron, then drops through.
                b.vx = U.clamp((rimX - b.x) * 3.2, -280, 280);
                b.vy = Math.max(b.vy, 150);
                b.x += (rimX - b.x) * .45;
                b.scoreable = true;
                b.catchable = false;
              } else if (b.state === 'shot'){
                // A miss kicks off the rim and away toward open court.
                b.vx += (s === 0 ? 1 : -1) * 70;
                b.vy = Math.max(b.vy, 50);
                b.scoreable = false;
                if (!b.missLabel){
                  b.missLabel = 'rim';
                  this.popup('OFF THE RIM!', rimX + (s === 0 ? 46 : -46), C.RIM_Y - 74, '#ffcf8a', 20, 1.0);
                }
              }
            }
          }
        }
      }

      // backboard
      const boardInner = b.x > 800 ? C.BOARD_R_X - C.BOARD_W : C.BOARD_L_X + C.BOARD_W;
      const nearBoard = Math.abs(b.x - boardInner) < b.r + 4;
      if (nearBoard && b.y > C.BOARD_TOP && b.y < C.BOARD_BOT){
        const away = b.x > 800 ? -1 : 1;
        if (U.sign(b.vx) === -away || Math.abs(b.vx) < 1){
          b.x = boardInner + away * (b.r + 5);
          b.vx = away * Math.abs(b.vx) * .62 + away * 30;
          b.vy *= .9;
          b.spin *= .7;
          b.catchable = true;
          AB.Audio.glass(this.pan(b.x));
          this.addShake(3.5);
          this.burst(b.x, b.y, '#cfe8ff', 5, 'spark', 130);

          if (b.state === 'shot' && b.intendedMake && b.outcome === 'bank_in'){
            // Bank it in: solve a drop that arrives at the rim centre.
            const rimX = b.x > 800 ? C.RIM_R : C.RIM_L;
            const dy = Math.max(1, C.RIM_Y - b.y);
            const vy0 = 170;
            const tFall = (-vy0 + Math.sqrt(vy0 * vy0 + 2 * C.GRAVITY * dy)) / C.GRAVITY;
            const dragK = (1 - Math.exp(-.16 * tFall)) / .16;
            b.vy = vy0;
            b.vx = (rimX - b.x) / Math.max(.08, dragK);
            b.scoreable = true;
            b.catchable = false;
          } else if (b.state === 'shot'){
            b.scoreable = false;
            if (!b.missLabel){
              b.missLabel = 'board';
              this.popup('OFF THE GLASS!', b.x + away * 34, b.y - 46, '#cfe8ff', 20, 1.0);
            }
          }
        }
      }

      // score detection + last-second rim rejection for misses
      if (b.state === 'shot' && b.vy > 0){
        for (let s = 0; s < 2; s++){
          const rimX = s === 0 ? C.RIM_L : C.RIM_R;
          if (b.prevY < C.RIM_Y - 2 && b.y >= C.RIM_Y - 2 && b.y < C.RIM_Y + 36 &&
              Math.abs(b.x - rimX) < 33){
            if (b.intendedMake && b.scoreable){
              this.hoops[s].netKick = 1;
              this.hoops[s].netSide = U.sign(b.vx);
              const shooter = b.shooter || this.players[0];
              this.scoreBasket(shooter, b.points, false, s);
              b.scoreable = false;
              b.catchable = false;
              b.vx *= .25;
              b.vy = Math.max(b.vy, 200);
              return;
            }
            if (!b.rattledOut){
              // A miss would have dropped through — reject it off the iron so
              // the ball can never ghost through the net without scoring.
              b.rattledOut = true;
              const out = b.x >= rimX ? 1 : -1;
              b.x = rimX + out * 40;
              b.y = C.RIM_Y - 12;
              b.vx = out * Math.max(Math.abs(b.vx), 170);
              b.vy = -Math.max(Math.abs(b.vy) * .35, 90);
              b.scoreable = false;
              b.catchable = true;
              this.hoops[s].rimFlash = 1;
              this.hoops[s].netKick = Math.max(this.hoops[s].netKick, .35);
              AB.Audio.rim(this.pan(rimX));
              this.addShake(3);
              this.burst(rimX + out * 34, C.RIM_Y, '#ffb15a', 5, 'spark', 170);
              if (!b.missLabel){
                b.missLabel = 'rim';
                this.popup('OFF THE RIM!', rimX + out * 46, C.RIM_Y - 74, '#ffcf8a', 20, 1.0);
              }
              return;
            }
          }
        }
      }

      // floor
      if (b.y + b.r > C.FLOOR_Y){
        b.y = C.FLOOR_Y - b.r;
        if (b.state === 'shot' && b.airball && !b.airballShown){
          b.airballShown = true;
          this.popup('AIRBALL!', b.x, C.FLOOR_Y - 176, '#ff7b6b', 26, 1.25);
          AB.Audio.land(this.pan(b.x), .35);
        }
        if (Math.abs(b.vy) > 60){
          b.vy = -Math.abs(b.vy) * .66;
          b.vx *= .9;
          b.spin = b.vx * .02;
          b.catchable = true;
          if (b.state === 'shot' && b.intendedMake) b.scoreable = true;
          AB.Audio.bounce(U.clamp(Math.abs(b.vy) / 480, .3, 1), this.pan(b.x));
          this.burst(b.x, C.FLOOR_Y, '#d6a56b', 4, 'dust', 70);
        } else {
          b.vy = 0;
          b.vx *= Math.exp(-5 * dt);
          b.catchable = true;
          if (b.state === 'shot'){
            // shot is over
            if (b.shooter) b.shooter.streak = 0;
            b.state = 'loose';
            b.shooter = null;
            b.scoreable = false;
            this.missResolved(b.x);
          }
        }
      }

      // playable bounds — the ball is free to leave the court footprint and
      // only ever turns around on the screen frame. Up above the backboard
      // there is nothing there to bounce off, and a ball resting behind the
      // glass at floor level is recovered by the dead-corner escape below.
      const BALL_L = 20, BALL_R = C.W - 20;
      if (b.x < BALL_L){
        b.x = BALL_L;
        if (b.vx < 0) b.vx = Math.abs(b.vx) * .45;
        b.vx += 26;            // ease back toward open court
      }
      if (b.x > BALL_R){
        b.x = BALL_R;
        if (b.vx > 0) b.vx = -Math.abs(b.vx) * .45;
        b.vx -= 26;
      }
      // ceiling — the ball stops dead at the roof, it never kicks off it
      if (b.y < 40 && b.vy < 0){ b.y = 40; b.vy = 0; }

      // dead-corner escape: a ball resting behind the backboard or in a
      // screen corner gets nudged back toward open court. There is no board
      // above the glass, so a ball floating up there is never kicked.
      const onFloor = b.y + b.r >= C.FLOOR_Y - 6;
      const slow = Math.abs(b.vx) < 46 && Math.abs(b.vy) < 46;
      const behindBoard = b.x < C.BOARD_L_X + 26 || b.x > C.BOARD_R_X - 26;
      if (slow && onFloor && (behindBoard || b.x < BALL_L + 40 || b.x > BALL_R - 40)){
        b.vx = (b.x < C.W / 2 ? 1 : -1) * 240;
        b.vy = -360;
        b.catchable = true;
        b.restT = 0;
      }

      // a shot that somehow lingers is declared dead so it cannot lock the game
      if (b.state === 'shot' && b.life > 4.5){
        b.state = 'loose';
        b.scoreable = false;
        b.catchable = true;
        if (b.shooter) b.shooter.streak = 0;
        b.shooter = null;
      }

      // stuck watchdog — if a loose ball stops where nobody can reach it,
      // hand it to the nearest player so play can never stall.
      if (b.state === 'loose' && b.catchable){
        const spd = Math.hypot(b.vx, b.vy);
        if (spd < 34) b.restT = (b.restT || 0) + dt;
        else b.restT = 0;
        if (b.restT > 1.8){
          b.restT = 0;
          let best = null, bd = 1e9;
          for (const p of this.players){
            const dd = Math.abs(p.x - b.x);
            if (dd < bd){ bd = dd; best = p; }
          }
          if (best){
            b.y = Math.min(b.y, C.FLOOR_Y - b.r);
            this.giveBall(best);
            return;
          }
        }
      } else {
        b.restT = 0;
      }

      // trail
      if (b.state === 'shot' || b.state === 'loose'){
        if (b.state === 'shot' || Math.abs(b.vy) > 300){
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 12) b.trail.shift();
        }
      }

      // pickups
      if (live && b.state !== 'dunk' && b.catchable){
        this.checkPickup();
      }

    },

    blockShot(def, b){
      b.blocked = true;
      b.state = 'loose';
      b.scoreable = false;
      b.catchable = true;
      if (b.shooter) b.shooter.streak = 0;
      b.shooter = null;
      b.vx = -b.vx * .35 + def.facing * 240;
      b.vy = 200;
      b.spin = 8;
      b.trail.length = 0;
      def.stats.blocks++;
      this.popup('BLOCKED!', b.x, b.y - 45, '#ff6b4a', 34, 1.2);
      this.addShake(12);
      this.doFlash(.32);
      this.slow = .3;
      AB.Audio.block(this.pan(def.x));
      AB.Audio.roar(.8);
      this.crowdLevel = 1;
      this.burst(b.x, b.y, '#ffffff', 16, 'spark', 320);
    },

    missResolved(x){
      this.crowdLevel = Math.max(.1, this.crowdLevel - .1);
    },

    checkPickup(){
      const b = this.ball;
      if (b.state === 'held') return;
      let best = null, bestD = 1e9;
      for (const p of this.players){
        if (p.pickupLock > 0) continue;
        if (p.state === 'dunk') continue;
        const h = this.playerH(p);
        const top = C.FLOOR_Y - p.z - (0.98 + (p.z > 20 ? .14 : 0)) * h;
        const bottom = C.FLOOR_Y - p.z - 8;
        const cx = p.x + p.facing * 10;
        const cy = U.clamp(b.y, top, bottom);
        const d = U.dist(b.x, b.y, cx, cy);
        if (d < 52 && d < bestD){ bestD = d; best = p; }
      }
      if (best){
        this.giveBall(best);
      }
    },

    giveBall(p){
      const b = this.ball;
      if (b.state === 'shot'){
        // missed shot / rebound
        if (b.shooter) b.shooter.streak = 0;
        b.shooter = null;
      }
      b.state = 'held';
      b.owner = p;
      b.lastTouch = p;
      b.catchable = false;
      b.scoreable = false;
      b.trail.length = 0;
      b.shooter = null;
      p.hasBall = true;
      p.charging = false;
      p.chargeT = 0;
      p.pickupLock = 0;
      p.graceT = .34;
      p.stumbleT = 0;
      p.dribblePhase = 0;
      p.state = 'idle';
      AB.Audio.grab(this.pan(p.x));
      this.burst(b.x, b.y, '#ffd9a3', 6, 'spark', 150);
      this.popup(p.idx === 0 ? 'P1 BALL' : 'P2 BALL', p.x, C.FLOOR_Y - 250, p.idx === 0 ? C.P1_COLOR : C.P2_COLOR, 16, .7);
    },

    /* ---------------- rules ---------------- */
    endQuarter(){
      if (this.phase === 'break' || this.phase === 'over') return;
      this.phase = 'break';
      this.breakT = 4.2;
      this.clock = 0;
      this.awaitShot = false;
      this.players.forEach(p => { p.charging = false; p.hasBall = false; p.state = 'idle'; });
      this.ball.state = 'loose';
      this.ball.catchable = false;
      AB.Audio.buzzer();
      AB.Audio.crowd(.6);
    },

    afterBreak(){
      const tied = this.score[0] === this.score[1];
      if (this.quarter >= 4){
        if (!tied){ this.gameOver(); return; }
        this.quarter++;
        this.clock = C.OVERTIME_TIME;
        this.placeTipoff();
        this.phase = 'countdown';
        this.countdownT = 3.4;
        this.popup(this.quarter === 5 ? 'OVERTIME' : 'DOUBLE OT', 800, 280, '#ffd166', 46, 2);
        AB.Audio.roar(.7);
        return;
      }
      this.quarter++;
      this.clock = C.QUARTER_TIME;
      this.placeTipoff();
      this.phase = 'countdown';
      this.countdownT = 3.2;
      AB.Audio.beep();
    },

    gameOver(){
      this.phase = 'over';
      this.clock = 0;
      this.players.forEach(p => {
        p.charging = false; p.hasBall = false;
        p.dunk = null; p.stateT = 0;
      });
      const winner = this.score[0] === this.score[1] ? -1 : (this.score[0] > this.score[1] ? 0 : 1);
      this.players.forEach(p => {
        if (winner === -1){
          p.state = 'celebrate';
          p.celebrate = 999;
        } else if (winner === p.idx){
          p.state = 'winner_celebrate';
          p.celebrate = 999;
        } else {
          p.state = 'loser_crying';
          p.celebrate = 0;
        }
        p.stateT = 0;
      });
      AB.Audio.buzzer();
      AB.Audio.roar(1);
      this.crowdLevel = 1;
      for (let i = 0; i < 90; i++){
        this.particles.push({
          kind: 'confetti',
          x: U.rand(100, 1500), y: U.rand(-100, 200),
          vx: U.rand(-120, 120), vy: U.rand(80, 280),
          life: U.rand(5, 3), t: 0,
          color: U.pick(['#ffd166', '#ff7a1a', '#37d9ff', '#ffffff', '#ff4d7e', '#7bffca']),
          size: U.rand(10, 5), rot: Math.random() * 6, spin: U.rand(8, -8), grav: 240
        });
      }
      if (AB.UI) AB.UI.showResults(this);
    },

    /* ---------------- particles / popups ---------------- */
    updateParticles(dt){
      const parts = this.particles;
      for (let i = parts.length - 1; i >= 0; i--){
        const p = parts[i];
        p.t += dt;
        if (p.t >= p.life){ parts.splice(i, 1); continue; }
        p.vy += p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        if (p.kind === 'confetti' && p.y + p.size > C.FLOOR_Y){
          p.y = C.FLOOR_Y - p.size;
          p.vy *= -.25;
          p.vx *= .6;
        }
      }
    },

    updatePopups(dt){
      for (let i = this.popups.length - 1; i >= 0; i--){
        const p = this.popups[i];
        p.t += dt;
        p.y += p.vy * dt;
        p.vy *= (1 - dt * 1.4);
        if (p.t >= p.life) this.popups.splice(i, 1);
      }
    },

    getSnapshot(){
      return {
        score: this.score.slice(),
        quarter: this.quarter,
        clock: this.clock,
        players: this.players.map(p => ({
          name: p.data.name, short: p.data.short, num: p.data.num,
          team: p.data.abbr, score: this.score[p.idx],
          onFire: p.onFire, fireT: p.fireT, air: p.air, stats: p.stats, colors: p.data.colors
        })),
        mode: this.mode, phase: this.phase
      };
    }
  };
})();
