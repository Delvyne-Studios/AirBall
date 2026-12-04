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
    tickLast: 4,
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
        stealWindup: 0, stealAir: false,
        pickupLock: 0, graceT: 0, shotLockT: 0,
        dribblePhase: 0, ballAnim: { x: 0, y: 0 },
        burstT: 0, burstDir: 0, burstCd: 0, lastDir: 0,
        beatT: 0, beatSide: 0, beatOpp: null, beatDone: false,
        dunk: null, celebrate: 0,
        mouth: 0, runDust: 0,
        stats: { pts: 0, fga: 0, fgm: 0, dunks: 0, steals: 0, blocks: 0, dribbles: 0, fires: 0, bestStreak: 0 },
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
      this.tickLast = 4;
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
      this.tickLast = 4;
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
      AB.Audio.ambient(true);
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
        p.shotLockT = 0;
        p.dribblePhase = 0;
      }
      this.ball = this.makeBall(800, 246, 'loose', -1);
      this.ball.vy = 0;
      this.ball.catchable = true;
      this.ball.scoreable = false;
    },

    placePossession(offIdx){
      const off = this.players[offIdx], def = this.players[1 - offIdx];
      // After a made basket the conceding side inbounds from its own end:
      // the new ball-handler starts back near the rim he defends (close, but
      // with room to build a head of steam), while the scorer retreats to just
      // behind the half-court line on his own side.
      const homeRim = off.attackDir > 0 ? C.RIM_L : C.RIM_R;
      // Conceder inbounds right by the rim he defends; the scorer walks back
      // to his own side of half court instead of camping in the backcourt.
      off.x = U.clamp(homeRim + off.attackDir * 230, C.COURT_L + 40, C.COURT_R - 40);
      def.x = U.clamp(800 + off.attackDir * 110, C.COURT_L + 40, C.COURT_R - 40);
      for (const p of this.players){
        p.z = 0; p.vx = 0; p.vz = 0; p.grounded = true; p.state = 'idle';
        p.charging = false; p.hasBall = false; p.dunk = null;
        p.stumbleT = 0; p.landT = 0; p.lockT = 0; p.pickupLock = 0; p.graceT = 0; p.stateT = 0;
        p.shotLockT = 0;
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
      AB.Audio.ambient(false);
      this.setupAttract();
    },

    pause(){
      if (this.mode !== 'match' || this.phase === 'over') return;
      this.paused = true;
      this.keys = {}; this.pressed = {}; this.released = {};
      this.players.forEach(p => { if (p.charging) this.cancelCharge(p); });
      AB.Audio.ambient(false);
      if (AB.UI) AB.UI.showPause(this);
      AB.Audio.uiBack();
    },

    resume(){
      if (!this.paused) return;
      this.paused = false;
      if (AB.UI) AB.UI.hideOverlay();
      AB.Audio.ambient(true);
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

    // DEFENSE sets how far a player can reach for a strip.
    stealReach(p){ return 58 + p.data.attrs.def * 0.55; },

    // DEFENSE also sets the block radius: long, smart defenders cover more
    // air around their hand. The fire boost widens it further.
    blockReach(p){
      const base = 38 + p.data.attrs.def * 0.34;   // DEF 50 ≈ 55px, DEF 99 ≈ 72px
      return base * (p.onFire ? C.FIRE_BLOCK : 1);
    },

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
        // The quarter-end card is on screen from the very first frame, and a
        // tap of either action key skips straight to the next quarter.
        if (this.hit('KeyF') || this.hit('KeyL') || this.hit('Space') || this.hit('Enter')){
          this.breakT = 0;
        }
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
        this.updateQuarterTicks();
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

    /* Three distinct beeps ring out over the final three seconds of every
       quarter (and overtime), with the last one pitched up before the horn. */
    updateQuarterTicks(){
      if (this.clock <= 0){ this.tickLast = 0; return; }
      const sec = Math.ceil(this.clock);
      if (this.clock > 3.0001){
        this.tickLast = sec;
        return;
      }
      if (sec >= 1 && sec !== this.tickLast){
        this.tickLast = sec;
        AB.Audio.beep(sec === 1);
      }
    },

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
        // A grounded reach now winds up briefly before it resolves. The
        // handler can read it and slip away; both players get the same window.
        if (p.stealWindup > 0){
          p.stealWindup = Math.max(0, p.stealWindup - dt);
          if (p.stealWindup <= 0) this.resolveSteal(p, p.stealAir);
        }
        p.stumbleT = Math.max(0, p.stumbleT - dt);
        p.lockT = Math.max(0, p.lockT - dt);
        p.landT = Math.max(0, p.landT - dt);
        p.celebrate = Math.max(0, p.celebrate - dt);
        p.pickupLock = Math.max(0, p.pickupLock - dt);
        p.graceT = Math.max(0, p.graceT - dt);
        p.shotLockT = Math.max(0, p.shotLockT - dt);
        p.airPop = Math.max(0, p.airPop - dt * 2.6);
        p.burstT = Math.max(0, p.burstT - dt);
        p.burstCd = Math.max(0, p.burstCd - dt);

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
        const canAct = allowInput && !p.stumbleT && !p.landT && !p.dunk && !p.lockT && !p.stealWindup;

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

        // ---- attacking dribble burst -----------------------------------
        // The speed explosion is only for a genuine drive at a set defender.
        // The handler must be moving toward his own basket with the defender
        // between him and the rim, close enough to contest. Reversing away or
        // dribbling in open space no longer gets a free boost.
        const hdlN = U.clamp((p.data.attrs.hdl || 0) / 100, 0, 1);
        // Every core burst number is 15% stronger than the original move.
        const DRIBBLE_BUFF = 1.15;
        const opp = this.opponent(p);
        const oppGap = Math.abs(opp.x - p.x);
        const drivingToScore = dir !== 0 && dir === p.attackDir;
        const oppGoalSide = (opp.x - p.x) * p.attackDir > 0;
        const oppClose = oppGap <= this.stealReach(opp) + 50;
        // Only kick off the boost when the drive starts: a fresh direction,
        // a turn back toward the rim, or exploding out of a standstill. The
        // Legend can explicitly request one when it decides to burst through
        // a reach, even if its feet are already moving that way.
        const forceBurst = isAI && p.ai && p.ai.forceBurst;
        const startingDrive = forceBurst || p.lastDir !== dir || Math.abs(p.vx) < 100 || p.vx * dir < 0;
        if (p.hasBall && p.grounded && drivingToScore && oppGoalSide && oppClose &&
            startingDrive && !p.dunk && !p.charging && p.state !== 'release' &&
            p.burstCd <= 0){
          p.burstT = (.26 + hdlN * .14) * DRIBBLE_BUFF;
          p.burstDir = dir;
          p.burstCd = (.50 - hdlN * .14) / DRIBBLE_BUFF;
          p.graceT = Math.max(p.graceT, (.12 + hdlN * .08) * DRIBBLE_BUFF);
          if (p.beatT <= 0){
            p.beatT = .68;
            p.beatSide = U.sign(opp.x - p.x) || -dir;
            p.beatOpp = opp;
            p.beatDone = false;
            AB.Audio.crossover(this.pan(p.x));
          }
        }
        if (isAI && p.ai) p.ai.forceBurst = false;
        if (dir !== 0) p.lastDir = dir;
        const burstOn = p.burstT > 0 && p.burstDir === dir;
        // The burst is the whole point of the move: an instant hard cut out
        // of his own momentum, and a higher top speed than his dribble pace
        // for a beat, so a well-timed crossover really does create daylight.
        const burstAccel = burstOn ? (2.75 + hdlN * .95) * DRIBBLE_BUFF : 1;
        const burstSpeed = burstOn ? (1.18 + hdlN * .16) * DRIBBLE_BUFF : 1;

        // movement: SPEED stat drives court velocity with a big, readable gap
        // between burners (spd 99) and big men. Court position is irrelevant
        // — the only situational cost is possession: whoever holds the ball
        // carries an extra body and moves visibly slower, except during the
        // attacking burst, where he gets to run at full pace for that beat.
        const carry = (p.hasBall && burstOn) ? 1.12 : (p.hasBall ? 0.90 : 1);
        const maxSpd = (150 + p.data.attrs.spd * 3.1) *
                       carry * (p.onFire ? C.FIRE_SPEED : 1) *
                       (isAI ? this.aiCfg().speed : 1);
        const accel = p.grounded ? (2200 + p.data.attrs.spd * 4.5) : 1200;
        if (p.dunk){
          this.updateDunk(p, dt);
        } else {
          if (dir !== 0) p.vx += dir * accel * burstAccel * dt;
          else p.vx *= Math.exp(-(p.grounded ? 11 : 2.2) * dt);
          p.vx = U.clamp(p.vx, -maxSpd * burstSpeed, maxSpd * burstSpeed);
          if (Math.abs(p.vx) > maxSpd && dir === 0) p.vx = U.sign(p.vx) * maxSpd;
          p.x += p.vx * dt;
          p.x = U.clamp(p.x, C.COURT_L + 36, C.COURT_R - 36);

          // jump physics: DNK/SPD drive vertical elevation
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

        // ---- did that cut actually beat him? --------------------------
        // The defender has to end up on the other side of the handler and
        // behind him relative to the rim he is attacking, inside the window.
        // That is a real broken ankle — a direction change on its own is just
        // a dribble move.
        if (p.beatT > 0){
          p.beatT = Math.max(0, p.beatT - dt);
          const opp = p.beatOpp;
          if (!p.beatDone && p.hasBall && opp && opp !== p){
            const flipped = U.sign(opp.x - p.x) === -p.beatSide;
            const behind = (p.x - opp.x) * p.attackDir > 8;
            if (flipped && behind){
              p.beatDone = true;
              p.stats.dribbles++;
              const line = ['GREAT DRIBBLE!', 'ANKLES!', 'CROSSOVER!', 'BROKE HIM!'][(Math.random() * 4) | 0];
              this.popup(line, p.x, C.FLOOR_Y - p.z - 214, '#9fe8ff', 22, 1.0);
              AB.Audio.roar(.22, this.pan(p.x));
              this.addShake(2.5);
              // Beating a defender is recognized, but nobody gets stunned or
              // frozen — the separation comes purely from the speed burst.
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
       Four real profiles. Nothing is faked behind the scenes: the CPU
       uses the exact same movement, shooting, steal, dunk, block and
       jump-shot rules as a human, and the level only changes how fast
       it reads the play, how well it spaces the floor and how wisely
       it picks its moments.
       ============================================================ */
    AI_LEVELS: {
      easy: {
        label: 'EASY',
        react: .24,          // still the slowest read, but no pushover
        speed: .96,          // slight handicap only — never a speed cheat
        standoff: 140,       // sags off the ball on defence
        shootRange: 430,     // will hoist from deep
        openGap: 112,
        dunkBias: .32,
        forcedShot: .30,
        pullUp: .30,
        useJumper: true,
        steal: .50,
        stealGap: 1.15,
        block: .38,
        lead: .12,
        mistakes: .035,
        patience: 3.0,       // how long it will probe before forcing a look
        feint: .16,          // how often it fakes a drive to bait a reach
        cross: .34,          // how often it sells a crossover before driving
        threeEye: .45,       // willingness to take a clean three
        dunkSmart: .35,      // only dunks when the runway is clearly safe
        closeout: 1.0,
        rebound: .55
      },
      medium: {
        label: 'MEDIUM',
        react: .08,
        speed: 1.00,
        standoff: 98,
        shootRange: 450,
        openGap: 108,
        dunkBias: .42,       // no longer a dunk-only robot
        forcedShot: .38,
        pullUp: .70,
        useJumper: true,
        steal: .85,
        stealGap: .72,
        block: .66,
        lead: .20,
        mistakes: .010,
        patience: 2.3,
        feint: .32,
        cross: .72,
        threeEye: .72,
        dunkSmart: .62,
        closeout: 1.12,
        rebound: .78
      },
      hard: {
        label: 'HARD',
        react: .028,         // reads the play almost every frame
        speed: 1.00,         // no hidden speed bonus — just better decisions
        standoff: 72,        // lives on your hip, goal-side
        shootRange: 500,     // hunts midrange and three
        openGap: 118,
        dunkBias: .54,
        forcedShot: .50,
        pullUp: .92,
        useJumper: true,
        steal: 1.25,         // attacks the ball whenever it is genuinely in reach
        stealGap: .42,
        block: .94,
        lead: .30,
        mistakes: 0,
        patience: 1.45,
        feint: .52,
        cross: 1.0,
        threeEye: 1.0,
        dunkSmart: .92,
        closeout: 1.35,
        rebound: 1.0
      },
      legend: {
        label: 'LEGEND',
        react: .008,         // reads the play every frame
        speed: 1.00,         // never faster than the human — only smarter
        standoff: 58,
        shootRange: 560,
        openGap: 132,
        dunkBias: .68,
        forcedShot: .62,
        pullUp: 1.0,
        useJumper: true,
        steal: 1.70,         // takes every genuine chance without a stat boost
        stealGap: .26,
        block: 1.0,
        lead: .40,
        mistakes: 0,
        patience: 1.05,
        feint: .70,
        cross: 1.0,
        threeEye: 1.0,
        dunkSmart: 1.0,
        closeout: 1.55,
        rebound: 1.0,
        legend: true
      }
    },

    aiCfg(){ return this.AI_LEVELS[this.difficulty] || this.AI_LEVELS.medium; },

    setupAI(p){
      p.isAI = true;
      p.ai = {
        t: .18, dir: 0, jump: false, act: false,
        pendingShot: 0, stealCd: .5, jumpCd: .4, lapse: 0, hold: 0,
        crossT: 0, crossCd: 0, crossDir: 0, driveT: 0, drivePending: false,
        hesitateT: 0, retreatT: 0, retreatDir: 0, protectCd: 0,
        lastMove: '', moveStreak: 0,
        // Legend-only action state: pump fake, proactive evasion, punish
        // timers. These are decisions, not stat changes.
        fakePhase: 0, fakeT: 0, fakeCd: 0, fakeBait: 0,
        evadeT: 0, evadeDir: 0, evadeCd: 0,
        punishT: 0, attackT: 0, forceBurst: false,
        // Legend only: live reads on how this opponent actually plays.
        // Nothing here changes a stat — the CPU simply adjusts its choices.
        intel: {
          oppHasBallT: 0, oppHoldT: 0, driveT: 0, dirChanges: 0,
          shots: 0, threes: 0, dunks: 0, shotHoldSum: 0,
          oppStealTries: 0, oppJumpsDef: 0,
          defGapSum: 0, defGapN: 0,
          lastFga: 0, lastDunks: 0,
          lastDir: 0, prevOppState: '',
          prevOppGroundedOff: true, prevOppGroundedDef: true,
          // Steal cadence: timestamps of every reach, so the Legend can
          // predict when the next swipe is coming and stay outside it.
          stealAt: [], lastStealT: -99, avgStealGap: .9,
          stealAttemptsMe: 0, stealsConceded: 0,
          // Turnover memory: which of our own moves keeps getting punished.
          losses: 0, lossMove: {}, lastLoss: null,
          prevAIHasBall: false, lastOppSteals: 0, offMove: 'drive', offDist: 999, offSide: 0,
          // Scoring reads: how this opponent actually beats us.
          conceded: 0, concededDunks: 0, concededThrees: 0,
          concededMid: 0, concededAtRim: 0, lastConcedeType: '',
          // Defensive reads.
          oppJumpRate: .25, oppReachRate: .2,
          enterRangeT: 0, baitReady: true,
          adaptT: 0
        },
        seed: Math.random() * 6.28
      };
    },

    /* Track the human's real tendencies over the course of the match:
       how often he drives, shoots threes, holds the ball, reaches for
       steals and leaves his feet. The Legend uses those reads to shade
       his defence and pick the right shot — never to boost a rating. */
    updateLegendIntel(p, dt, opp, handler){
      const ai = p.ai;
      if (!ai || !ai.intel || !opp) return;
      const it = ai.intel;

      if (handler === opp){
        it.oppHasBallT += dt;
        it.oppHoldT += dt;

        // The rim the human is attacking is the one the AI defends.
        const targetRim = p.attackDir > 0 ? C.RIM_L : C.RIM_R;
        const driveDir = U.sign(targetRim - opp.x);
        if (Math.abs(opp.vx || 0) > 36 && U.sign(opp.vx) === driveDir) it.driveT += dt;
        const dir = U.sign(opp.vx || 0);
        if (dir && dir !== it.lastDir) it.dirChanges++;
        it.lastDir = dir;

        // Detect a new shot/dunk from the real stat counters.
        if (opp.stats.fga > it.lastFga){
          const dunked = opp.state === 'dunk' ||
                         (this.ball && this.ball.state === 'dunk') ||
                         opp.stats.dunks > it.lastDunks;
          if (!dunked){
            const shotX = this.ball ? this.ball.x : opp.x;
            const shotDist = Math.abs(shotX - targetRim);
            it.shots++;
            if (shotDist > C.THREE_DIST) it.threes++;
            it.shotHoldSum += it.oppHoldT;
          } else {
            it.dunks++;
          }
          it.lastFga = opp.stats.fga;
          it.lastDunks = opp.stats.dunks;
          it.oppHoldT = 0;
        }

        if (!opp.grounded && it.prevOppGroundedOff) it.oppJumpsDef++;
        it.prevOppGroundedOff = opp.grounded;
      } else {
        it.oppHoldT = 0;
        it.lastDir = 0;
        it.prevOppGroundedOff = opp.grounded;
      }

      // Reads made while the Legend has the ball: how tightly is the human
      // defending, how often does he reach, and does he leave his feet?
      if (p.hasBall){
        it.defGapSum += Math.abs(opp.x - p.x);
        it.defGapN++;

        // Every reach is timestamped. The Legend uses the rhythm of those
        // swipes to anticipate the next one instead of reacting after it lands.
        if (opp.state === 'steal' && it.prevOppState !== 'steal'){
          it.stealAt.push(this.t);
          if (it.stealAt.length > 12) it.stealAt.shift();
          it.lastStealT = this.t;
          it.stealAttemptsMe++;
          let sum = 0;
          for (let i = 1; i < it.stealAt.length; i++) sum += it.stealAt[i] - it.stealAt[i - 1];
          if (it.stealAt.length > 2) it.avgStealGap = sum / (it.stealAt.length - 1);
        }
        if (!opp.grounded && it.prevOppGroundedDef) it.oppJumpsDef++;
        it.prevOppGroundedDef = opp.grounded;

        // Keep a live snapshot of our own action so a turnover can be
        // attributed to the exact move and spacing that caused it.
        it.offMove = ai.lastMove || 'drive';
        it.offDist = Math.abs(opp.x - p.x);
        it.offSide = U.sign(opp.x - p.x);

        // Time spent inside the defender's danger radius. If he keeps
        // crowding, the next swipe is imminent and spacing must be restored.
        if (Math.abs(opp.x - p.x) <= this.stealReach(opp) + 30) it.enterRangeT += dt;
        else it.enterRangeT = Math.max(0, it.enterRangeT - dt * 2);
      } else {
        it.prevOppGroundedDef = opp.grounded;
        it.enterRangeT = 0;
      }

      // Turnover memory: we had the rock, and the opponent's steal counter
      // just went up. Record the move, distance and side so the exact failed
      // action is never blindly repeated.
      if (opp.stats.steals > it.lastOppSteals){
        const n = opp.stats.steals - it.lastOppSteals;
        it.lastOppSteals = opp.stats.steals;
        if (it.prevAIHasBall && !p.hasBall && this.phase === 'live'){
          it.losses += n;
          it.stealsConceded += n;
          const key = it.offMove || 'drive';
          it.lossMove[key] = (it.lossMove[key] || 0) + n;
          it.lastLoss = { move: key, dist: it.offDist, side: it.offSide, t: this.t };
          it.baitReady = true;
        }
      }
      it.prevAIHasBall = p.hasBall;

      // Defensive tendencies, normalised to readable rates.
      if (it.defGapN > 30){
        it.oppReachRate = U.clamp(it.stealAttemptsMe / Math.max(1, it.defGapN / 60), 0, 1);
      }
      if (it.oppHasBallT > 2){
        it.oppJumpRate = U.clamp(it.oppJumpsDef / Math.max(1, it.oppHasBallT / 2.5), 0, 1);
      }

      it.prevOppState = opp.state;
    },

    /* A basket against us is stored as a pattern, not just a number. The
       Legend changes its closeouts and shot defence based on what actually
       beat it — no rating is touched. */
    learnFromConcede(defender, scorer, points, isDunk, shot){
      if (!defender || !defender.isAI || !defender.ai) return;
      const it = defender.ai.intel;
      if (!it) return;
      it.conceded++;
      let type = 'mid';
      if (isDunk) type = 'dunk';
      else if (points === 3) type = 'three';
      else {
        const d = shot && shot.shotDist != null ? shot.shotDist
                : Math.abs(scorer.x - this.ownRim(scorer));
        type = d < 150 ? 'rim' : 'mid';
      }
      if (type === 'dunk') it.concededDunks++;
      else if (type === 'three') it.concededThrees++;
      else if (type === 'rim') it.concededAtRim++;
      else it.concededMid++;
      it.lastConcedeType = type;
      // Spend a few seconds adapting: tighter closeout on threes, deeper
      // help on dunks, a hand up on mid-range pull-ups.
      it.adaptT = 6;
    },

    updateAIBrain(p, dt, canAct){
      const ai = p.ai;
      if (!ai) return;
      const cfg = this.aiCfg();
      const b = this.ball;
      const opp = this.opponent(p);
      const handler = this.players.find(q => q.hasBall);

      // The Legend studies the human every frame. Other levels skip this.
      if (cfg.legend) this.updateLegendIntel(p, dt, opp, handler);

      ai.stealCd = Math.max(0, ai.stealCd - dt);
      ai.jumpCd = Math.max(0, (ai.jumpCd || 0) - dt);
      ai.pendingShot = Math.max(0, ai.pendingShot - dt);
      ai.protectCd = Math.max(0, (ai.protectCd || 0) - dt);
      ai.hesitateT = Math.max(0, (ai.hesitateT || 0) - dt);
      ai.fakeCd = Math.max(0, (ai.fakeCd || 0) - dt);
      ai.evadeCd = Math.max(0, (ai.evadeCd || 0) - dt);
      ai.hold = p.hasBall ? (ai.hold || 0) + dt : 0;
      if (ai.intel) ai.intel.adaptT = Math.max(0, (ai.intel.adaptT || 0) - dt);
      ai.act = false;
      ai.jump = false;

      // A rise-and-fire is queued by jumping, then released once airborne.
      let firedPending = false;
      if (ai.pendingShot > 0 && !p.grounded && p.hasBall){
        ai.act = true;
        ai.pendingShot = 0;
        firedPending = true;
      }

      ai.t += dt;
      if (!canAct){ ai.dir = 0; return; }
      if (firedPending) return;

      const atkRim = this.ownRim(p);
      const defRim = p.attackDir > 0 ? C.RIM_L : C.RIM_R;
      const oppDist = Math.abs(opp.x - p.x);
      const dist = Math.abs(p.x - atkRim);
      const dunkR = this.dunkDist(p);
      const reach = this.stealReach(opp);
      // Where a drive should stop. Running all the way to the rim overshoots
      // behind the backboard, where a dunk would travel back through the
      // defender — the easiest strip in the game. Brake at the launch spot.
      const launchSpot = atkRim - p.attackDir * Math.max(64, dunkR * .55);
      const pastRim = (p.x - atkRim) * p.attackDir > 0;

      // ---- Legend: finish a pump fake without ever releasing the ball ----
      // Jumping with the ball but no shot queued looks exactly like a dunk
      // take-off. If the defender bites, he is in the air when we land.
      if (cfg.legend && ai.fakePhase){
        if (ai.fakePhase === 1){
          ai.dir = 0;
          if (p.grounded) ai.fakePhase = 2;
          return;
        }
        // Landed: the bait is over. Explode into the open lane immediately.
        ai.fakePhase = 0;
        ai.fakeCd = 1.1 + Math.random() * .5;
        ai.driveT = .36;
        ai.evadeT = 0;
      }

      if (cfg.legend && p.hasBall){
        const goalSide = (opp.x - p.x) * p.attackDir > 0;
        const oppAir = !opp.grounded || opp.z > 24;
        const oppLocked = opp.lockT > 0 || opp.stumbleT > 0 || opp.landT > 0 || opp.state === 'steal';
        const oppActive = opp.grounded && !oppLocked;
        // An airborne defender can still rake the ball instantly on the way
        // up, so he is not "safe" just because his feet are off the floor.
        const oppThreat = !oppLocked && (oppActive || oppDist <= reach + 44);
        const closing = Math.max(0, (opp.vx || 0) * U.sign(p.x - opp.x));
        const canDunkNow = p.grounded && dist < dunkR * .96 && p.shotLockT <= 0 && !pastRim;
        const dunkSafeNow = canDunkNow && (
          oppDist > 148 || oppAir || oppLocked || opp.blockT > 0 ||
          (!goalSide && oppDist > 105) || Math.abs(opp.x - atkRim) > dist + 60
        );
        const safeGap = reach + (oppThreat ? 74 : 30);
        const predicted = oppThreat && closing > 28 &&
                          oppDist <= safeGap + closing * .26;
        const dangerNow = oppThreat && (oppDist <= reach + 36 || predicted);
        const grace = p.graceT > 0;
        const burstReady = p.burstCd <= 0 && p.grounded && p.state !== 'release';
        const driveDir = Math.sign(launchSpot - p.x) || p.attackDir;

        // ---- Legend press break -----------------------------------------
        // The instant the opponent commits to a reach, either blow past him
        // inside the burst's grace window, or leave the reach entirely.
        if (opp.stealWindup > 0 && !grace && ai.fakePhase === 0){
          if (burstReady && !pastRim && driveDir === p.attackDir &&
              oppDist <= reach + 60){
            ai.forceBurst = true;
            ai.evadeT = 0; ai.crossT = 0; ai.retreatT = 0; ai.hesitateT = 0;
            ai.driveT = Math.max(ai.driveT || 0, .34);
            ai.dir = driveDir;
            ai.lastMove = 'drive';
            return;
          }
          let away = U.sign(p.x - opp.x) || -p.attackDir;
          const leftRoom = p.x - (C.COURT_L + 36);
          const rightRoom = (C.COURT_R - 36) - p.x;
          if (away < 0 && leftRoom < 50 && rightRoom > leftRoom) away = 1;
          if (away > 0 && rightRoom < 50 && leftRoom > rightRoom) away = -1;
          ai.evadeDir = away;
          ai.evadeT = Math.max(.30, C.STEAL_WINDUP + .20);
          ai.crossT = 0; ai.retreatT = 0; ai.hesitateT = 0; ai.driveT = 0;
          ai.dir = away;
          ai.lastMove = 'dodge';
          return;
        }

        // Never dunk from behind the rim: the take-off would carry the ball
        // back through the defender. Reset to the proper launch spot first.
        if (pastRim && ai.fakePhase === 0){
          ai.evadeT = 0; ai.crossT = 0; ai.retreatT = 0; ai.hesitateT = 0;
          ai.driveT = 0;
          ai.dir = Math.abs(launchSpot - p.x) > 12 ? U.sign(launchSpot - p.x) : 0;
          ai.lastMove = 'reset';
          return;
        }

        // A set defender between us and the rim is a wall, not a door.
        // Without a burst to attack through, keep the ball outside his reach
        // instead of dribbling into a free steal. This is what stops the
        // "run at each other and strip the inbound" loop.
        if (!grace && oppThreat && goalSide && oppDist < reach + 58 &&
            ai.fakePhase === 0){
          if (burstReady && driveDir === p.attackDir){
            ai.forceBurst = true;
            ai.evadeT = 0; ai.crossT = 0; ai.retreatT = 0; ai.hesitateT = 0;
            ai.driveT = Math.max(ai.driveT || 0, .30);
            ai.dir = driveDir;
            ai.lastMove = 'drive';
            return;
          }
          if (ai.evadeT <= 0){
            let away = U.sign(p.x - opp.x) || -p.attackDir;
            const leftRoom = p.x - (C.COURT_L + 40);
            const rightRoom = (C.COURT_R - 40) - p.x;
            if (away < 0 && leftRoom < 60 && rightRoom > leftRoom) away = 1;
            if (away > 0 && rightRoom < 60 && leftRoom > rightRoom) away = -1;
            ai.evadeDir = away;
            ai.evadeT = .30 + Math.random() * .16;
            ai.crossT = 0; ai.retreatT = 0; ai.hesitateT = 0;
            ai.driveT = 0;
            ai.dir = away;
            ai.lastMove = 'evade';
            return;
          }
        }

        // Boxed in at the rim. If this opponent is jump-happy, sell the
        // dunk and step past him after he leaves his feet. This comes first:
        // a block-first defender is easier to beat with a fake than a burst.
        const jumpHappy = ai.intel &&
          (ai.intel.oppJumpRate > .22 || ai.intel.oppJumpsDef >= 3);
        const boxedAtRim = canDunkNow && !dunkSafeNow && oppActive && oppDist < 150;
        if (boxedAtRim && ai.fakeCd <= 0 && !grace && jumpHappy){
          ai.jump = true;
          ai.fakePhase = 1;
          ai.fakeT = 0;
          ai.fakeCd = 1.3 + Math.random() * .6;
          ai.dir = 0;
          ai.lastMove = 'fake';
          return;
        }

        // The defender whiffed (or left his feet): cancel every retreat and
        // attack the open floor at once.
        if (oppLocked || (oppAir && oppDist < 190)){
          ai.evadeT = 0;
          ai.crossT = 0;
          ai.retreatT = 0;
          ai.hesitateT = 0;
        } else if (dangerNow && !dunkSafeNow){
          // 1. Burst available and the defender is between us and the rim:
          //    the drive's grace window is the same protection a human
          //    gets, so attack through the pressure instead of retreating.
          if (burstReady && goalSide && ai.fakePhase === 0){
            ai.forceBurst = true;
            ai.evadeT = 0;
            ai.crossT = 0;
            ai.retreatT = 0;
            ai.hesitateT = 0;
            ai.driveT = Math.max(ai.driveT || 0, .28);
            ai.dir = driveDir;
            ai.lastMove = 'drive';
            return;
          }
          // 2. No burst window: slip out of reach, let him chase, then
          //    re-attack the moment the burst is back.
          if (!grace && ai.evadeT <= 0 && ai.fakePhase === 0){
            let away = U.sign(p.x - opp.x) || -p.attackDir;
            const leftRoom = p.x - (C.COURT_L + 40);
            const rightRoom = (C.COURT_R - 40) - p.x;
            if (away < 0 && leftRoom < 60 && rightRoom > leftRoom) away = 1;
            if (away > 0 && rightRoom < 60 && leftRoom > rightRoom) away = -1;
            ai.evadeDir = away;
            ai.evadeT = .28 + Math.random() * .14;
            ai.crossT = 0; ai.retreatT = 0; ai.hesitateT = 0;
            ai.driveT = 0;
            ai.dir = away;
            ai.lastMove = 'evade';
            return;
          }
        }

        // Not quite in steal range but close enough to contest: a read-based
        // pump fake when the defender has shown he jumps at dunks.
        if (boxedAtRim && ai.fakeCd <= 0 && !grace &&
            (jumpHappy || opp.stealCd > .18 || Math.random() < .22)){
          ai.jump = true;
          ai.fakePhase = 1;
          ai.fakeT = 0;
          ai.fakeCd = 1.3 + Math.random() * .6;
          ai.dir = 0;
          ai.lastMove = 'fake';
          return;
        }
      }

      // ---- committed change of direction ---------------------------
      // The CPU sells a hard reverse for a beat, then explodes back toward
      // the rim. It uses the same movement rules and burst window as a human.
      if (ai.crossT > 0){
        ai.crossT = Math.max(0, ai.crossT - dt);
        ai.dir = ai.crossDir;
        if (ai.crossT <= 0) ai.driveT = .58 + cfg.cross * .42 + Math.random() * .16;
        return;
      }
      if (ai.retreatT > 0){
        ai.retreatT = Math.max(0, ai.retreatT - dt);
        ai.dir = ai.retreatDir;
        if (ai.retreatT <= 0) ai.driveT = .52 + cfg.cross * .34;
        return;
      }
      if (ai.evadeT > 0){
        ai.evadeT = Math.max(0, ai.evadeT - dt);
        ai.dir = ai.evadeDir;
        if (ai.evadeT <= 0) ai.driveT = .32 + cfg.cross * .24;
        return;
      }
      if (ai.driveT > 0){
        ai.driveT = Math.max(0, ai.driveT - dt);
        ai.dir = Math.abs(launchSpot - p.x) > 12 ? U.sign(launchSpot - p.x) : 0;
        return;
      }
      if (ai.hesitateT > 0){ ai.dir = 0; return; }

      if (ai.t < cfg.react) return;
      ai.t = 0;

      // Legend: turn the tracked tendencies into real decisions.
      const it = cfg.legend ? ai.intel : null;
      const oppThreeRate = it && it.shots >= 2 ? it.threes / it.shots : .35;
      const oppDriveRate = it && it.oppHasBallT > 2 ? it.driveT / it.oppHasBallT : .42;
      const oppQuickShot = it && it.shots >= 2 ? (it.shotHoldSum / it.shots) < 1.05 : false;
      const oppReaches = it ? it.oppReachRate : .2;

      // hesitation / spacing out
      if (ai.lapse > 0){ ai.lapse--; ai.dir = 0; return; }
      if (Math.random() < cfg.mistakes){ ai.lapse = 1; ai.dir = 0; return; }

      // ---- a shot is in the air: block it or crash the glass ---------
      if (b && b.state === 'shot' && b.shooter && b.shooter !== p){
        const br = this.blockReach(p);
        const closeJumper = !!b.jumpShot && (b.shotDist || 0) < 210;
        const nearFlight = Math.abs(b.x - p.x) < br + (closeJumper ? 130 : 105);
        // Jump the instant the release is close enough to touch: the same
        // airborne contest a human gets, just read without hesitation. A
        // close jumper gives a longer window because it hangs at the rim.
        const jumpWindow = closeJumper ? .56 : .34;
        if (p.grounded && ai.jumpCd <= 0 && b.life < jumpWindow && nearFlight && Math.random() < cfg.block){
          ai.jumpCd = .52;
          ai.dir = U.sign(b.x - p.x) || p.facing;
          ai.jump = true;
          ai.act = true;             // in-air action also rakes at the ball
          return;
        }
        // otherwise get between the shooter and the rim / chase the rebound
        const targetRim = b.x > 800 ? C.RIM_R : C.RIM_L;
        const spot = targetRim - U.sign(targetRim - p.x) * 64;
        ai.dir = Math.abs(spot - p.x) > 16 ? U.sign(spot - p.x) : 0;
        if (p.grounded && ai.jumpCd <= 0 && Math.abs(b.x - p.x) < 88 && b.y > C.RIM_Y + 40 && (b.vy || 0) > 40 && Math.random() < cfg.rebound){
          ai.jumpCd = .5;
          ai.jump = true;
        }
        return;
      }

      // ---- offense ---------------------------------------------------
      if (p.hasBall){
        const goalSide = (opp.x - p.x) * p.attackDir > 0;
        const oppAir = !opp.grounded || opp.z > 24;
        const oppLocked = opp.lockT > 0 || opp.stumbleT > 0 || opp.landT > 0 || opp.state === 'steal';
        const canDunk = p.grounded && dist < dunkR * .96 && p.shotLockT <= 0 && !pastRim;
        const inRange = dist < cfg.shootRange;
        const three = dist > C.THREE_DIST;
        // If the human has been reaching all game, the Legend shortens its
        // leash and attacks before the next swipe can land.
        const heat = cfg.legend && oppReaches > .38;
        const desperate = ai.hold > cfg.patience + .7 || this.clock < 5 ||
                         (heat && ai.hold > .95);
        // Grace is a real shield: while it is active, a swipe cannot connect.
        // Attack through it instead of retreating from a steal that cannot land.
        const shielded = p.graceT > 0;
        const danger = oppDist <= reach + 32 && !oppLocked && !shielded;
        const underPressure = oppDist < 155 && !oppLocked;

        // A dunk is only a good look when the defender cannot meet it at the
        // rim. The CPU checks the same block window a human would: distance,
        // whether the defender is goal-side, and whether he is already late
        // (airborne, locked, or recovering from a contest).
        const dunkSafe = canDunk && (
          oppDist > 148 || oppAir || oppLocked || opp.blockT > 0 ||
          (!goalSide && oppDist > 105) || Math.abs(opp.x - atkRim) > dist + 60
        );
        if (dunkSafe){
          ai.act = true;
          ai.dir = 0;
          ai.lastMove = 'dunk';
          return;
        }
        // With the clock or the possession running out, take the rim anyway.
        if (canDunk && desperate && Math.random() < cfg.dunkBias){
          ai.act = true;
          ai.dir = 0;
          ai.lastMove = 'dunk';
          return;
        }

        // Shot selection: clean threes get taken, contested jumpers go up
        // over the closeout with the jump-shot bonus, and smothered looks
        // are turned into drives instead of forced bricks.
        if (p.shotLockT <= 0 && inRange && dist > dunkR * .84){
          const cleanLook = oppDist > (three ? 100 : 74) && !danger;
          const goodLook = cleanLook || oppLocked || (desperate && oppDist > 56);
          if (goodLook && Math.random() < (three ? cfg.threeEye : 1)){
            const rise = cfg.useJumper && p.grounded && underPressure && Math.random() < cfg.pullUp;
            if (rise){
              ai.jump = true;
              ai.pendingShot = .52;
            } else {
              ai.act = true;
            }
            ai.dir = 0;
            ai.lastMove = three ? 'three' : 'jumper';
            return;
          }
        }

        // The defender is beaten, airborne, or still recovering from a miss:
        // attack the rim immediately while the lane is open.
        if (oppLocked || (oppAir && oppDist < 190)){
          const launch = atkRim - p.attackDir * Math.max(58, dunkR * .6);
          const diff = launch - p.x;
          ai.dir = Math.abs(diff) < 14 ? 0 : U.sign(diff);
          ai.lastMove = 'drive';
          return;
        }

        // The handler is inside the defender's strip window. Do not offer a
        // free steal: use a varied escape (never the same move twice in a
        // row), create separation with the normal burst, then re-attack.
        if (danger || (goalSide && oppDist < reach + 54)){
          if (ai.protectCd <= 0){
            ai.protectCd = .42 + Math.random() * .34;
            const moves = cfg.legend
              ? ['cross', 'hesitate', 'retreat', 'evade']
              : ['cross', 'hesitate', 'retreat'];
            // Drop any escape that has been burned repeatedly. The Legend
            // remembers which move this opponent keeps stripping.
            if (cfg.legend && it){
              const safeMoves = moves.filter(m => (it.lossMove[m] || 0) < 3);
              if (safeMoves.length >= 2){ moves.length = 0; moves.push(...safeMoves); }
            }
            let choice = moves[(Math.random() * moves.length) | 0];
            // Never repeat the move that just got stripped, and lean away
            // from any action this opponent has punished repeatedly.
            if (choice === ai.lastMove){
              choice = moves[(moves.indexOf(choice) + 1 + ((Math.random() * 2) | 0)) % moves.length];
            }
            if (cfg.legend && it){
              const recentLoss = it.lastLoss && (this.t - it.lastLoss.t) < 9;
              if (recentLoss && choice === it.lastLoss.move){
                choice = moves[(moves.indexOf(choice) + 1) % moves.length];
              }
              const punished = it.lossMove[choice] || 0;
              if (punished >= 2){
                let alt = moves[(moves.indexOf(choice) + 1) % moves.length];
                if ((it.lossMove[alt] || 0) < punished) choice = alt;
              }
            }
            ai.lastMove = choice;
            const escapeDir = U.sign(p.x - opp.x) || -p.attackDir;
            if (choice === 'cross'){
              ai.crossDir = escapeDir;
              ai.crossT = .13 + Math.random() * .13 + (1 - cfg.cross) * .08;
              ai.driveT = 0;
              ai.dir = ai.crossDir;
              return;
            }
            if (choice === 'hesitate'){
              ai.hesitateT = .14 + Math.random() * .16;
              ai.driveT = 0;
              ai.dir = 0;
              return;
            }
            if (choice === 'evade'){
              ai.evadeDir = escapeDir;
              ai.evadeT = .16 + Math.random() * .14;
              ai.driveT = 0;
              ai.dir = escapeDir;
              return;
            }
            ai.retreatT = .16 + Math.random() * .14;
            ai.retreatDir = escapeDir;
            ai.dir = escapeDir;
            return;
          }
          // Still recovering from the last move: step out of strip range
          // rather than standing in it and gifting the ball away.
          const safe = opp.x - p.attackDir * (reach + 36);
          const d = safe - p.x;
          ai.dir = Math.abs(d) > 12 ? U.sign(d) : 0;
          return;
        }

        // Clear lane: push the ball to the launch spot, not past the rim.
        const diff = launchSpot - p.x;
        ai.dir = Math.abs(diff) < 14 ? 0 : U.sign(diff);
        if (oppDist < 74 && ai.dir === 0) ai.dir = -U.sign(opp.x - p.x) || p.attackDir;
        ai.lastMove = 'drive';
        return;
      }

      // ---- loose ball: chase it, jump for a high rebound -----------------
      if (!handler){
        const px = U.clamp(b.x + (b.vx || 0) * cfg.lead, C.COURT_L + 36, C.COURT_R - 36);
        const diff = px - p.x;
        ai.dir = Math.abs(diff) > 14 ? U.sign(diff) : 0;
        if (p.grounded && ai.jumpCd <= 0 && Math.abs(b.x - p.x) < 88 && b.y < C.FLOOR_Y - 125 && Math.random() < cfg.rebound){
          ai.jumpCd = .55;
          ai.jump = true;
        }
        return;
      }

      // ---- on-ball defence ----------------------------------------------
      if (handler === p) return;
      const toRim = U.sign(defRim - handler.x);
      let standoff = cfg.standoff;
      const handlerRimDist = Math.abs(handler.x - defRim);
      // Elite defenders crowd the driver once he turns the corner, but never
      // park just outside their own steal window (that would be a free stall).
      if (cfg.steal >= .65) standoff = handlerRimDist < 340 ? 58 : 82;
      // Close out a shooter instead of sagging into the paint.
      if (handler.shotLockT <= 0 && handlerRimDist < 490){
        standoff = Math.min(standoff, 56 + (1.5 - cfg.closeout) * 22);
      }
      if (cfg.legend){
        // Use the live read: crowd a three-point shooter / quick release,
        // but stay a step off a driver so he cannot turn the corner cleanly.
        if (oppThreeRate > .42 || oppQuickShot) standoff = Math.min(standoff, 48);
        if (oppDriveRate > .50) standoff = Math.min(standoff, 62);
        // Learn from what actually scored. Threes earn a tighter closeout;
        // dunks/rim finishes earn a deeper help position; mid pull-ups earn
        // a hand in the shooting pocket.
        if (it && it.conceded > 0){
          const dunkRate = it.concededDunks / it.conceded;
          const threeRate = it.concededThrees / it.conceded;
          if (threeRate > .40) standoff = Math.min(standoff, 46);
          if (dunkRate > .35) standoff = Math.min(standoff, 54);
          if (it.adaptT > 0){
            if (it.lastConcedeType === 'three') standoff = Math.min(standoff, 44);
            else if (it.lastConcedeType === 'dunk' || it.lastConcedeType === 'rim') standoff = Math.min(standoff, 52);
          }
        }
      }
      const standX = U.clamp(handler.x + toRim * standoff, C.COURT_L + 40, C.COURT_R - 40);
      const diff = standX - p.x;
      ai.dir = Math.abs(diff) > 14 ? U.sign(diff) : 0;
      const gap = Math.abs(handler.x - p.x);

      // Read the release/dunk the moment it starts and go up with it. This is
      // the same jump + block window a human has, only without the delay.
      const dunking = !!handler.dunk;
      // A ball-handler who jumps WITHOUT releasing is pump-faking. The Legend
      // keeps its feet and waits for him to come back down; only a real
      // release or a committed dunk earns a contest.
      const fakeJump = cfg.legend && handler.hasBall && !handler.grounded && !handler.dunk &&
                       !(b && b.state === 'shot' && b.shooter === handler);
      const shooting = handler.state === 'release' ||
                       (b && b.state === 'shot' && b.shooter === handler) ||
                       (!cfg.legend && !handler.grounded && handler.hasBall);
      if (!fakeJump && (dunking || shooting) && gap < 155 && p.grounded && ai.jumpCd <= 0){
        ai.jumpCd = .55;
        if (Math.random() < Math.min(.98, cfg.block)){
          ai.dir = U.sign(handler.x - p.x) || p.facing;
          ai.jump = true;
          ai.act = true;             // in-air action rakes at the ball too
          return;
        }
      }

      // On-ball pressure. A clean steal is deterministic in this game, so the
      // defender has to actually reach when the handler is in front of him.
      // Hard attacks the ball every time it is genuinely in range; lower
      // levels still pick their spots so they are not a vacuum cleaner.
      if (ai.stealCd <= 0){
        const reach = this.stealReach(p);
        const inReach = gap <= reach * 1.05;
        // Legend: if the ball is genuinely in reach and the handler is not
        // protected, take it. No extra reach, no stat boost — just zero
        // hesitation on the chances the rules already allow.
        const canRake = handler.graceT <= 0 || handler.state === 'dunk';
        const rakeVert = handler.state === 'dunk'
          ? Math.abs((handler.z || 0) - (p.z || 0)) <= 185
          : Math.abs((handler.z || 0) - (p.z || 0)) <= 140;
        // The reach now winds up, so only commit when the handler cannot
        // simply side-step it: he is recovering, shooting, dunking, or already
        // deep inside the reach radius.
        const trapped = handler.lockT > 0 || handler.stumbleT > 0 || handler.landT > 0 ||
                        handler.state === 'dunk' || handler.state === 'release' ||
                        handler.shotLockT > 0 || gap <= reach - 34;
        if (cfg.legend && gap <= reach && rakeVert && canRake && trapped && ai.stealCd <= 0){
          ai.act = true;
          ai.stealCd = cfg.stealGap;
          return;
        }
        // The Legend never sprays a reach it cannot finish. A whiffed reach
        // is an 0.8s lock, so it only commits when the handler is trapped.
        if (cfg.legend) return;
        if (inReach || gap < 96){
          const exposed = (inReach ? .54 : 0) +
                          (handler.charging ? .50 : 0) +
                          (handler.state === 'dunk' ? .85 : 0) +
                          (handler.state === 'release' ? .45 : 0) +
                          (handler.lockT > 0 ? .45 : 0) +
                          ((handler.vx || 0) * U.sign(p.x - handler.x) > 45 ? .24 : 0) +
                          (handler.graceT > 0 ? -.55 : 0);
          if (exposed > 0 && Math.random() < Math.min(.98, cfg.steal * exposed)) ai.act = true;
          ai.stealCd = cfg.stealGap;
        }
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
      // Only chirp when the meter crosses a third, not on every single gain —
      // that used to turn every basket into a little high beep.
      if (p.air > before && p.air < 1 &&
          Math.floor(p.air * 3) > Math.floor(before * 3)){
        AB.Audio.airUp(Math.floor(p.air * 3));
      }
      if (p.air >= 1) this.ignite(p);
    },

    ignite(p){
      p.air = 1;
      p.onFire = true;
      p.fireT = C.FIRE_TIME;
      p.airPop = 1;
      p.stats.fires++;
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
      // DNK and SPD drive vertical elevation. High-flyers get a clearly
      // higher lift than ground-bound guards.
      const vert = p.data.attrs.dnk * .7 + p.data.attrs.spd * .3;
      const jh = (78 + vert * 1.05) * (p.onFire ? 1.05 : 1);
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
        // Post-steal settle: the handler cannot immediately rise into a shot
        // or dunk. Movement and the crossover burst stay available.
        if (p.shotLockT > 0) return;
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
        // In mid-air: this is a contest, but a defender who is right on top
        // of the handler can still rake the ball loose. Hopping over someone
        // no longer makes the ball untouchable.
        p.blockT = 0.45;
        p.state = 'block';
        AB.Audio.jump(this.pan(p.x));
        const off = this.players.find(q => q.hasBall);
        if (off && off !== p && Math.abs(off.x - p.x) <= this.stealReach(p)){
          this.trySteal(p, true);
        }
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

      // The arc is a genuine step down, and every extra step behind it is
      // worse. Deep threes are a low-percentage shot, not a free bucket.
      const behindArc = Math.max(0, dist - C.THREE_DIST);
      const threeDrop = three
        ? 0.74 * U.clamp(1 - behindArc / 760, 0.16, 1)
        : 1;
      // From very deep there is still a *tiny* prayer, scaled by shooting
      // skill: elite snipers keep a sliver of a chance, everyone else is
      // effectively zero. It never becomes a guaranteed miss.
      const farBase = U.clamp(1 - behindArc / 900, 0.015, 1);
      const shotSkill = 0.55 + 0.45 * Math.pow(shtN, 2);
      const farK = three ? Math.pow(farBase, 2 / shotSkill) : 1;

      // Defender contest (distance, verticality, block attempt, DEF rating).
      let contest = this.contestFactor(p);
      if (isJumpShot){
        // Elevating over the contest helps a lot.
        contest = 1 - (1 - contest) * 0.55;
      }
      const contestK = 0.45 + 0.55 * contest;

      // A jump shot is a flat +15% accuracy boost — always a gain, never a
      // penalty. Fire mode and clutch add a little on top.
      const clutch = ((this.quarter >= 4) && this.clock < 20) ? ((a.sht / 100) * 0.05) : 0;
      const groundAcc = U.clamp(makeBase * rangeK * threeDrop * farK * contestK + clutch, 0.0002, 0.95);
      // Fire is a 20% boost to the shot, not a licence to never miss.
      let acc = U.clamp(groundAcc * (isJumpShot ? 1.15 : 1) * (p.onFire ? C.FIRE_ACC : 1), 0.0001, 0.98);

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
      const isMake = Math.random() < acc;
      const courtSide = -p.attackDir;   // from the rim toward open court
      const boardSide = p.attackDir;    // from the rim toward the backboard
      let outcome, ex = 0, airball = false;

      if (isMake){
        const r = Math.random();
        outcome = r < .64 ? 'swish' : (r < .86 ? 'rim_in' : 'bank_in');
      } else {
        // Airball odds: much rarer for elite shooters, a little higher from
        // deep and for low-SHT players. Even then it stays close to the rim.
        const airChance = U.clamp(0.025 + (1 - shtN) * 0.11 +
                                  (dist > C.THREE_DIST ? 0.015 : 0) +
                                  (dist > 700 ? 0.015 : 0), 0.015, 0.15);
        const r = Math.random();
        if (r < airChance) outcome = 'airball';
        else if (r < airChance + 0.42) outcome = 'rim_out';
        else if (r < airChance + 0.74) outcome = 'bank_out';
        else outcome = 'bank_rim_out';
      }

      if (outcome === 'swish')          ex = U.rand(-8, 8);
      else if (outcome === 'rim_in')    ex = courtSide * U.rand(11, 19);
      else if (outcome === 'rim_out')   ex = courtSide * (C.RIM_HALF + 7);
      else if (outcome === 'bank_in')   ex = boardSide * (C.RIM_HALF + 20);
      else if (outcome === 'bank_out' || outcome === 'bank_rim_out') ex = boardSide * (C.RIM_HALF + 26);
      else if (outcome === 'airball'){  ex = courtSide * U.rand(46, 92); airball = true; }

      const et = (Math.random() - 0.5) * 0.05;
      const handX = releaseX;
      // Very close releases start below the front iron. Elevate the shooter
      // into a layup/ floater release so the ball starts at rim height and
      // arcs over the front iron instead of clipping it on the way up.
      const closeShot = dist < 120;
      if (closeShot && p.z < 170){
        p.z = 170;
        p.grounded = false;
        p.vz = Math.max(0, p.vz || 0);
      }
      const closeLift = closeShot ? 35 : 0;
      const handY = C.FLOOR_Y - p.z - 1.22 * this.playerH(p) - closeLift;
      const tx = rimX + ex;
      const boardShot = outcome === 'bank_in' || outcome === 'bank_out' || outcome === 'bank_rim_out';
      const ty = boardShot ? C.RIM_Y - U.rand(58, 96)
               : airball ? C.RIM_Y + U.rand(36, 70)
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
      b.scored = false;
      b.noPickupT = 0;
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
    trySteal(def, air = false){
      if (def.stealCd > 0 || def.stumbleT > 0 || def.lockT > 0 || def.stealWindup > 0) return;
      def.stealCd = air ? 0.50 : 0.42;
      def.state = 'steal';
      def.stateT = 0;
      def.vx = 0;
      def.stealAir = !!air;
      // The defender commits to the reach; the strip lands a beat later.
      // Both players get this same read-and-react window.
      if (air){
        def.stealWindup = 0;
        this.resolveSteal(def, true);
        return;
      }
      def.stealWindup = C.STEAL_WINDUP;
    },

    resolveSteal(def, air = false){
      def.stealWindup = 0;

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
      const reach = this.stealReach(def);  // DEF 50 ≈ 85px, DEF 99 ≈ 112px
      const gap = off ? Math.abs(off.x - def.x) : Infinity;
      const dz = off ? Math.abs((off.z || 0) - (def.z || 0)) : Infinity;
      // A walked-in shot leaves the hand at release — the hand has to be on it.
      const handOk = !stripBall || U.dist(stripBall.x, stripBall.y, handX, handY) <= 118;

      // A dunk is fair game right up until the slam, and a shooter can be
      // stuffed while airborne — that is why the vertical window is generous.
      const dunkStrip = !!off && off.state === 'dunk' && !!off.dunk && off.dunk.t < off.dunk.dur * .60;
      const vertOK = dz <= (dunkStrip || stripBall ? 190 : (air ? 240 : 150));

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
        def.shotLockT = C.STEAL_SHOOT_CD;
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
        // A grounded whiff is punished with a short recovery lock. An air
        // steal attempt is part of a contest, so it just stays a block —
        // nobody gets frozen in the sky for guessing wrong.
        if (air){
          def.blockT = Math.max(def.blockT, .3);
          def.state = 'block';
          def.stateT = 0;
          return;
        }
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
      const build = p.data.body.build;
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
        style: dnk > 95 ? (build > 1.05 ? 'power_shatter' : 'tomahawk') : (dnk > 85 ? 'one_hand_slam' : 'layup_dunk')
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

      // Block window — DEF sets the defender's reach, so a long, high-DEF
      // shot-blocker (Shaq, Giannis, Jordan) covers more air than a guard.
      if (!d.blocked && k > .18 && k < .58){
        const def = this.opponent(p);
        const br = this.blockReach(def);
        if (def.blockT > 0 && def.z > 30 && Math.abs(def.x - p.x) < br + 78){
          let blockChance = (def.data.attrs.def - p.data.attrs.dnk * 0.45) / 100;
          if (def.onFire) blockChance += .08;
          blockChance = U.clamp(blockChance, .10, .85);
          if (Math.random() < blockChance){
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
            b.scored = false;
            b.shooter = null;
            b.noPickupT = .32;                 // no instant magnet grab
            b.x = p.x - p.attackDir * 48;      // swatted away from the rim
            b.y = C.FLOOR_Y - p.z - 130;
            b.vx = -p.attackDir * 380;
            b.vy = -200;
            b.spin = -p.attackDir * 10;
            if (b.trail) b.trail.length = 0;
            p.hasBall = false;
            p.pickupLock = .7;                 // dunker cannot just re-grab it
            def.pickupLock = 0;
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
        AB.Audio.swish(this.pan(p.x), true);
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
    scoreBasket(p, points, isDunk, rimIdx, shot){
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
      // The CPU remembers exactly how it was beaten and adjusts next trip.
      this.learnFromConcede(conceder, scorer, points, isDunk, shot);

      const rimX = rimIdx === 0 ? C.RIM_L : C.RIM_R;
      const col = team === 0 ? C.P1_COLOR : C.P2_COLOR;
      // Only a shot that touched nothing on the way in gets the clean splash.
      const cleanNet = isDunk || !!(shot && shot.clean);
      // A basket that drops after the clock hits zero is a buzzer beater.
      const buzzer = this.clock <= 0.001;
      this.doFlash(buzzer ? .45 : (isDunk ? .6 : .25));
      this.addShake(buzzer ? 13 : (isDunk ? 20 : 6));
      this.popup(`+${points}`, rimX, C.RIM_Y - 60, col, isDunk ? 54 : 42, 1.3);
      if (buzzer){
        this.triggerBuzzerBeater(rimX);
      } else {
        const words = isDunk ? ['MONSTER SLAM!', 'POSTERIZED!', 'SHATTERED!'] : (points === 3 ? ['SPLASH!', 'LIMITLESS!', 'FROM DOWNTOWN!'] : ['BUCKET!', 'TOO EASY!', 'AND ONE!']);
        this.popup(words[(Math.random() * words.length) | 0], rimX, C.RIM_Y - 115, '#ffffff', 24, 1.4);
      }
      this.burst(rimX, C.RIM_Y + 20, '#ffd27a', isDunk ? 14 : 10, 'spark', 380);
      AB.Audio.swish(this.pan(rimX), cleanNet);
      AB.Audio.roar(isDunk ? 1 : .65, this.pan(rimX));
      this.crowdLevel = Math.min(1, this.crowdLevel + (isDunk ? .7 : .4));
      this.slow = buzzer ? .24 : (isDunk ? .4 : 0);

      // Small score celebration for scorer!
      scorer.celebrate = 1.8;
      scorer.state = 'celebrate';
      scorer.stateT = 0;

      this.phase = 'dead';
      this.deadT = buzzer ? 2.3 : (isDunk ? 2.2 : 1.6);
      this.deadNext = buzzer ? (() => this.endQuarter()) : (() => this.placePossession(1 - team));
      this.ballFanfare(rimX, isDunk);
    },

    /* Buzzer beater — a nice moment, not a coronation. */
    triggerBuzzerBeater(rimX){
      this.buzzerBanner = 1.6;
      this.crowdLevel = Math.min(1, this.crowdLevel + .45);
      this.slow = Math.max(this.slow, .22);
      AB.Audio.roar(.7, this.pan(rimX));
      this.popup('AT THE HORN!', rimX, C.RIM_Y - 120, '#ffffff', 22, 1.5);
      this.burst(rimX, C.RIM_Y + 12, '#ffd166', 16, 'spark', 360);
      // a little confetti, not a blizzard
      for (let i = 0; i < 22; i++){
        this.particles.push({
          kind: 'confetti',
          x: U.rand(-40, C.W + 40), y: U.rand(-260, -10),
          vx: U.rand(-70, 70), vy: U.rand(120, 260),
          life: U.rand(2.4, 1.6), t: 0,
          color: U.pick(['#ffd166', '#ff7a1a', '#37d9ff', '#ffffff', '#ff4d7e', '#7bffca']),
          size: U.rand(8, 4), rot: Math.random() * 6, spin: U.rand(7, -7), grav: 240
        });
      }
    },

    ballFanfare(rimX, isDunk){
      // little confetti from the rim
      const n = isDunk ? 9 : 14;
      for (let i = 0; i < n; i++){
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
      if (b.noPickupT > 0) b.noPickupT = Math.max(0, b.noPickupT - dt);

      if (b.state === 'shot'){
        // block check — reach scales with the defender's DEF rating.
        // Close jump shots hang around the cylinder longer, so a defender who
        // rises with the shooter gets a real stuff window instead of only the
        // tiny sliver a long-range jumper provides.
        const closeJumper = !!b.jumpShot && (b.shotDist || 0) < 210;
        const blockWindow = closeJumper ? .56 : .34;
        if (b.life < blockWindow){
          for (const d of this.players){
            if (d === b.shooter || d.blockT <= 0) continue;
            if (!d.data) continue;
            const hh = this.playerH(d);
            const hx = d.x + d.facing * 20;
            const hy = C.FLOOR_Y - d.z - (1.0 + (d.z > 20 ? .1 : 0)) * hh;
            let br = this.blockReach(d);
            if (closeJumper) br *= 1.20;
            const highHand = closeJumper ? hy - 38 : hy - 30;
            if (U.dist(b.x, b.y, hx, hy) < br || U.dist(b.x, b.y, hx, highHand) < br * .9){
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
          if (dist < rr && dist > .01){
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

              if (b.state === 'shot'){
                // Pure iron: the bounce above is the whole outcome. A shot can
                // still rattle in, but nothing is nudged or teleported to
                // manufacture a make.
                b.vx += (s === 0 ? 1 : -1) * 70;
                b.vy = Math.max(b.vy, 50);
                b.scoreable = false;
                if (!b.missLabel){
                  b.missLabel = 'rim';
                  this.popup('RIM!', rimX + (s === 0 ? 46 : -46), C.RIM_Y - 74, '#ffcf8a', 20, 1.0);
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

      // score detection — purely geometric. If the ball actually falls through
      // the cylinder it counts; if it clips iron and comes out, it does not.
      // There is no pre-decided "this one is a make" gate and no invisible
      // rejection swat, so the net result always matches the flight.
      if (b.state === 'shot' && !b.scored && !b.blocked && b.vy > 0){
        for (let s = 0; s < 2; s++){
          const rimX = s === 0 ? C.RIM_L : C.RIM_R;
          const crossed = b.prevY < C.RIM_Y && b.y >= C.RIM_Y;
          const inside = Math.abs(b.x - rimX) < C.RIM_HALF - 6;
          if (crossed && inside){
            b.scored = true;
            this.hoops[s].netKick = 1;
            this.hoops[s].netSide = U.sign(b.vx);
            const shooter = b.shooter || this.players[0];
            this.scoreBasket(shooter, b.points, false, s, {
              clean: b.outcome === 'swish' && !b.hitRim,
              shotDist: b.shotDist
            });
            b.scoreable = false;
            b.catchable = false;
            b.vx *= .25;
            b.vy = Math.max(b.vy, 200);
            return;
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
      b.scored = false;
      b.catchable = true;
      b.noPickupT = .18;
      if (b.shooter){
        b.shooter.streak = 0;
        b.shooter.pickupLock = .45;   // shooter cannot instantly re-gather it
      }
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
      if (b.noPickupT > 0) return;   // a blocked ball is briefly ungrabbable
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
      this.breakT = 3.6;
      this.clock = 0;
      this.tickLast = 0;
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
        this.tickLast = 4;
        this.placeTipoff();
        this.phase = 'countdown';
        this.countdownT = 3.4;
        this.popup(this.quarter === 5 ? 'OVERTIME' : 'DOUBLE OT', 800, 280, '#ffd166', 46, 2);
        AB.Audio.roar(.7);
        return;
      }
      this.quarter++;
      this.clock = C.QUARTER_TIME;
      this.tickLast = 4;
      this.placeTipoff();
      this.phase = 'countdown';
      this.countdownT = 3.2;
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
      AB.Audio.ambient(false);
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
