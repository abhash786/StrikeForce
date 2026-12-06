export interface RetroPadInput {
  mx: number; // -1, 0, 1
  my: number; // -1, 0, 1
  jump: boolean;
  shoot: boolean;
  lock: boolean;
  slide: boolean;
  bomb: boolean;
}

class RetroController {
  private root: HTMLDivElement | null = null;
  private dpadZone: HTMLDivElement | null = null;
  private clusterZone: HTMLDivElement | null = null;
  private dpadArrows: Record<string, HTMLDivElement> = {};
  private dpadKnob: HTMLDivElement | null = null;
  private btnJump: HTMLButtonElement | null = null;
  private btnFire: HTMLButtonElement | null = null;
  private btnLock: HTMLButtonElement | null = null;
  private btnSlide: HTMLButtonElement | null = null;
  private btnBomb: HTMLButtonElement | null = null;

  private dpadPointerId: number | null = null;
  private jumpPointers = new Set<number>();
  private firePointers = new Set<number>();
  private lockPointers = new Set<number>();
  private slidePointers = new Set<number>();
  private bombPointers = new Set<number>();
  private bombCount = 1;

  private mx = 0;
  private my = 0;
  private userOverride: boolean | null = null;
  private playing = false;
  private hasPlatformPad = false;

  private isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }

  public isCustomActive(): boolean {
    if (!this.playing) return false;
    if (this.userOverride !== null) return this.userOverride;
    return this.isTouchDevice() && !this.hasPlatformPad;
  }

  public toggleUserOverride(): boolean {
    const next = !(this.userOverride ?? this.isCustomActive());
    this.userOverride = next;
    this.applyVisibility();
    return next;
  }

  public isToggledOn(): boolean {
    return this.userOverride ?? (this.isTouchDevice() && !this.hasPlatformPad);
  }

  public syncVisibility(playing: boolean, hasPlatformPad: boolean): boolean {
    this.playing = playing;
    this.hasPlatformPad = hasPlatformPad;
    return this.applyVisibility();
  }

  public setBombCount(count: number): void {
    this.bombCount = Math.max(0, count);
    if (this.btnBomb) {
      this.btnBomb.textContent = `BOMB ${this.bombCount}`;
      this.btnBomb.style.opacity = this.bombCount > 0 ? '0.92' : '0.4';
    }
  }

  private applyVisibility(): boolean {
    const active = this.isCustomActive();
    if (active) {
      this.ensureDom();
      if (this.root) this.root.style.display = 'flex';
    } else {
      this.resetInputs();
      if (this.root) this.root.style.display = 'none';
    }
    return active;
  }

  public getInput(): RetroPadInput {
    if (!this.isCustomActive()) {
      return { mx: 0, my: 0, jump: false, shoot: false, lock: false, slide: false, bomb: false };
    }
    return {
      mx: this.mx,
      my: this.my,
      jump: this.jumpPointers.size > 0,
      shoot: this.firePointers.size > 0,
      lock: this.lockPointers.size > 0,
      slide: this.slidePointers.size > 0,
      bomb: this.bombPointers.size > 0,
    };
  }

  private resetInputs(): void {
    this.dpadPointerId = null;
    this.mx = 0;
    this.my = 0;
    this.jumpPointers.clear();
    this.firePointers.clear();
    this.lockPointers.clear();
    this.slidePointers.clear();
    this.bombPointers.clear();
    this.updateVisuals();
  }

  private ensureDom(): void {
    if (this.root) return;
    const host = document.getElementById('game-root') || document.body;

    const styleId = 'retro-controller-styles';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.textContent = `
        #retro-pad-overlay {
          position: absolute;
          inset: 0;
          z-index: 40;
          pointer-events: none;
          display: none;
          align-items: flex-end;
          justify-content: space-between;
          padding: 6px max(10px, env(safe-area-inset-right, 10px)) max(6px, env(safe-area-inset-bottom, 6px)) max(10px, env(safe-area-inset-left, 10px));
          font-family: 'Silkscreen', monospace;
        }
        .retro-pad-shell {
          pointer-events: auto;
          touch-action: none;
          background: radial-gradient(circle at 50% 50%, rgba(15, 23, 42, 0.42), rgba(6, 9, 19, 0.56));
          border: 1.5px solid rgba(148, 163, 184, 0.42);
          box-shadow: inset 0 1px 4px rgba(255,255,255,0.08), 0 4px 12px rgba(0,0,0,0.4);
          opacity: 0.68;
          transition: opacity 0.1s ease;
        }
        .retro-pad-shell.is-active {
          opacity: 0.96;
        }
        .retro-dpad-bezel {
          width: 120px;
          height: 120px;
          border-radius: 50%;
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .retro-dpad-cross-h, .retro-dpad-cross-v {
          position: absolute;
          background: rgba(30, 41, 59, 0.48);
          border: 1.5px solid rgba(100, 116, 139, 0.52);
          border-radius: 6px;
          pointer-events: none;
        }
        .retro-dpad-cross-h {
          width: 90px;
          height: 30px;
        }
        .retro-dpad-cross-v {
          width: 30px;
          height: 90px;
        }
        .retro-dpad-dir {
          position: absolute;
          font-size: 10px;
          font-weight: bold;
          color: rgba(203, 213, 225, 0.72);
          pointer-events: none;
          transition: color 0.06s, text-shadow 0.06s;
        }
        .retro-dpad-dir.active {
          color: #22d3ee;
          text-shadow: 0 0 10px #22d3ee;
        }
        .retro-dpad-knob {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          background: radial-gradient(circle at 35% 35%, rgba(148, 163, 184, 0.75), rgba(30, 41, 59, 0.75));
          border: 1.5px solid rgba(203, 213, 225, 0.68);
          pointer-events: none;
          position: relative;
          z-index: 2;
          transition: transform 0.04s linear;
        }
        .retro-action-cluster {
          pointer-events: none;
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 6px;
          opacity: 0.72;
          transition: opacity 0.1s ease;
        }
        .retro-action-cluster.is-active {
          opacity: 0.98;
        }
        .retro-btn-row {
          display: flex;
          align-items: flex-end;
          gap: 10px;
        }
        .retro-arcade-btn {
          pointer-events: auto;
          touch-action: none;
          border-radius: 50%;
          border: 2px solid rgba(226, 232, 240, 0.72);
          font-family: 'Silkscreen', monospace;
          font-weight: bold;
          color: #ffffff;
          text-shadow: 0 1px 3px rgba(0,0,0,0.85);
          box-shadow: inset 0 -3px 0 rgba(0,0,0,0.28), 0 3px 8px rgba(0,0,0,0.45);
          cursor: pointer;
          transition: transform 0.05s, filter 0.05s;
        }
        .retro-arcade-btn.pressed {
          transform: translateY(2px) scale(0.95);
          filter: brightness(1.22);
          box-shadow: inset 0 -1px 0 rgba(0,0,0,0.35), 0 0 12px currentColor;
        }
        .retro-btn-fire {
          width: 56px;
          height: 56px;
          font-size: 10px;
          background: radial-gradient(circle at 35% 30%, rgba(251, 113, 133, 0.78), rgba(190, 18, 60, 0.78));
          border-color: rgba(253, 164, 175, 0.85);
          color: #fff1f2;
        }
        .retro-btn-jump {
          width: 60px;
          height: 60px;
          font-size: 10px;
          margin-bottom: 5px;
          background: radial-gradient(circle at 35% 30%, rgba(56, 189, 248, 0.78), rgba(3, 105, 161, 0.78));
          border-color: rgba(125, 211, 252, 0.85);
          color: #f0f9ff;
        }
        .retro-util-row {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .retro-btn-lock, .retro-btn-slide, .retro-btn-bomb {
          pointer-events: auto;
          touch-action: none;
          padding: 4px 9px;
          min-height: 26px;
          border-radius: 10px;
          border: 1.5px solid rgba(148, 163, 184, 0.7);
          background: linear-gradient(180deg, rgba(71, 85, 105, 0.74), rgba(30, 41, 59, 0.78));
          color: #e2e8f0;
          font-family: 'Silkscreen', monospace;
          font-size: 9px;
          font-weight: bold;
          cursor: pointer;
        }
        .retro-btn-slide {
          border-color: rgba(45, 212, 191, 0.78);
          background: linear-gradient(180deg, rgba(15, 118, 110, 0.76), rgba(19, 78, 74, 0.8));
          color: #ccfbf1;
        }
        .retro-btn-bomb {
          border-color: rgba(251, 191, 36, 0.78);
          background: linear-gradient(180deg, rgba(220, 38, 38, 0.76), rgba(127, 29, 29, 0.8));
          color: #fef3c7;
        }
        .retro-btn-lock.pressed {
          background: linear-gradient(180deg, #f59e0b, #b45309);
          border-color: #fde047;
          color: #ffffff;
        }
        .retro-btn-slide.pressed {
          background: linear-gradient(180deg, #22d3ee, #0284c7);
          border-color: #a5f3fc;
          color: #ffffff;
        }
        .retro-btn-bomb.pressed {
          background: linear-gradient(180deg, #f97316, #b91c1c);
          border-color: #fef08a;
          color: #ffffff;
        }
        @media (max-width: 960px), (max-height: 540px), (pointer: coarse) {
          #retro-pad-overlay {
            padding: 4px max(8px, env(safe-area-inset-right, 8px)) max(4px, env(safe-area-inset-bottom, 4px)) max(8px, env(safe-area-inset-left, 8px));
          }
          .retro-dpad-bezel {
            width: 108px;
            height: 108px;
          }
          .retro-dpad-cross-h { width: 82px; height: 28px; }
          .retro-dpad-cross-v { width: 28px; height: 82px; }
          .retro-dpad-knob { width: 22px; height: 22px; }
          .retro-btn-fire { width: 52px; height: 52px; font-size: 9px; }
          .retro-btn-jump { width: 56px; height: 56px; font-size: 9px; margin-bottom: 4px; }
          .retro-btn-row { gap: 9px; }
          .retro-util-row { gap: 5px; }
          .retro-btn-lock, .retro-btn-slide, .retro-btn-bomb { padding: 3px 8px; min-height: 24px; font-size: 9px; }
        }
      `;
      document.head.appendChild(style);
    }

    const root = document.createElement('div');
    root.id = 'retro-pad-overlay';

    // Left: 8-way Retro D-Pad
    const dpad = document.createElement('div');
    dpad.className = 'retro-pad-shell retro-dpad-bezel';

    const crossH = document.createElement('div');
    crossH.className = 'retro-dpad-cross-h';
    const crossV = document.createElement('div');
    crossV.className = 'retro-dpad-cross-v';
    dpad.appendChild(crossH);
    dpad.appendChild(crossV);

    const dirSpecs: Array<{ id: string; char: string; style: Partial<CSSStyleDeclaration> }> = [
      { id: 'up', char: '▲', style: { top: '8px', left: '50%', transform: 'translateX(-50%)' } },
      { id: 'down', char: '▼', style: { bottom: '8px', left: '50%', transform: 'translateX(-50%)' } },
      { id: 'left', char: '◀', style: { left: '8px', top: '50%', transform: 'translateY(-50%)' } },
      { id: 'right', char: '▶', style: { right: '8px', top: '50%', transform: 'translateY(-50%)' } },
      { id: 'ul', char: '◤', style: { top: '14px', left: '16px', fontSize: '9px' } },
      { id: 'ur', char: '◥', style: { top: '14px', right: '16px', fontSize: '9px' } },
      { id: 'dl', char: '◣', style: { bottom: '14px', left: '16px', fontSize: '9px' } },
      { id: 'dr', char: '◢', style: { bottom: '14px', right: '16px', fontSize: '9px' } },
    ];
    dirSpecs.forEach((spec) => {
      const el = document.createElement('div');
      el.className = 'retro-dpad-dir';
      el.textContent = spec.char;
      Object.assign(el.style, spec.style);
      dpad.appendChild(el);
      this.dpadArrows[spec.id] = el;
    });

    const knob = document.createElement('div');
    knob.className = 'retro-dpad-knob';
    dpad.appendChild(knob);
    this.dpadKnob = knob;
    this.dpadZone = dpad;

    const updateDpadFromPointer = (clientX: number, clientY: number) => {
      const rect = dpad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const deadzone = rect.width * 0.11;
      if (dist < deadzone) {
        this.mx = 0;
        this.my = 0;
      } else {
        // 8-way sector snapping (every 45 degrees)
        const angle = Math.atan2(dy, dx);
        const sector = Math.round(angle / (Math.PI / 4));
        const snapped = sector * (Math.PI / 4);
        const cxVec = Math.cos(snapped);
        const cyVec = Math.sin(snapped);
        this.mx = Math.abs(cxVec) > 0.35 ? Math.sign(cxVec) : 0;
        this.my = Math.abs(cyVec) > 0.35 ? Math.sign(cyVec) : 0;
      }
      this.updateVisuals();
    };

    dpad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.dpadPointerId = e.pointerId;
      dpad.setPointerCapture(e.pointerId);
      updateDpadFromPointer(e.clientX, e.clientY);
    });
    dpad.addEventListener('pointermove', (e) => {
      if (this.dpadPointerId !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      updateDpadFromPointer(e.clientX, e.clientY);
    });
    const endDpad = (e: PointerEvent) => {
      if (this.dpadPointerId !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this.dpadPointerId = null;
      this.mx = 0;
      this.my = 0;
      this.updateVisuals();
    };
    dpad.addEventListener('pointerup', endDpad);
    dpad.addEventListener('pointercancel', endDpad);
    dpad.addEventListener('lostpointercapture', endDpad);

    // Right: Retro Arcade Action Cluster (BOMB, SLIDE, AIM LOCK, FIRE, JUMP)
    const cluster = document.createElement('div');
    cluster.className = 'retro-action-cluster';
    this.clusterZone = cluster;

    const utilRow = document.createElement('div');
    utilRow.className = 'retro-util-row';

    const bombBtn = document.createElement('button');
    bombBtn.type = 'button';
    bombBtn.className = 'retro-btn-bomb';
    bombBtn.textContent = `BOMB ${this.bombCount}`;
    bombBtn.style.opacity = this.bombCount > 0 ? '0.92' : '0.4';
    this.btnBomb = bombBtn;

    const slideBtn = document.createElement('button');
    slideBtn.type = 'button';
    slideBtn.className = 'retro-btn-slide';
    slideBtn.textContent = 'SLIDE';
    this.btnSlide = slideBtn;

    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'retro-btn-lock';
    lockBtn.textContent = 'LOCK';
    this.btnLock = lockBtn;

    const btnRow = document.createElement('div');
    btnRow.className = 'retro-btn-row';

    const fireBtn = document.createElement('button');
    fireBtn.type = 'button';
    fireBtn.className = 'retro-arcade-btn retro-btn-fire';
    fireBtn.textContent = 'FIRE';
    this.btnFire = fireBtn;

    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'retro-arcade-btn retro-btn-jump';
    jumpBtn.textContent = 'JUMP';
    this.btnJump = jumpBtn;

    const bindHoldBtn = (btn: HTMLButtonElement, set: Set<number>) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        set.add(e.pointerId);
        btn.setPointerCapture(e.pointerId);
        this.updateVisuals();
      });
      const release = (e: PointerEvent) => {
        if (!set.has(e.pointerId)) return;
        e.preventDefault();
        e.stopPropagation();
        set.delete(e.pointerId);
        this.updateVisuals();
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    };

    bindHoldBtn(fireBtn, this.firePointers);
    bindHoldBtn(jumpBtn, this.jumpPointers);
    bindHoldBtn(lockBtn, this.lockPointers);
    bindHoldBtn(slideBtn, this.slidePointers);
    bindHoldBtn(bombBtn, this.bombPointers);

    window.addEventListener('blur', () => this.resetInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetInputs();
    });

    utilRow.appendChild(bombBtn);
    utilRow.appendChild(slideBtn);
    utilRow.appendChild(lockBtn);
    btnRow.appendChild(fireBtn);
    btnRow.appendChild(jumpBtn);
    cluster.appendChild(utilRow);
    cluster.appendChild(btnRow);

    root.appendChild(dpad);
    root.appendChild(cluster);
    host.appendChild(root);
    this.root = root;
  }

  private updateVisuals(): void {
    const mx = this.mx;
    const my = this.my;
    if (this.dpadKnob) {
      this.dpadKnob.style.transform = `translate(${mx * 13}px, ${my * 13}px)`;
    }
    const setActive = (key: string, on: boolean) => {
      this.dpadArrows[key]?.classList.toggle('active', on);
    };
    setActive('up', my < 0 && mx === 0);
    setActive('down', my > 0 && mx === 0);
    setActive('left', mx < 0 && my === 0);
    setActive('right', mx > 0 && my === 0);
    setActive('ul', mx < 0 && my < 0);
    setActive('ur', mx > 0 && my < 0);
    setActive('dl', mx < 0 && my > 0);
    setActive('dr', mx > 0 && my > 0);

    const dpadEngaged = this.dpadPointerId !== null;
    this.dpadZone?.classList.toggle('is-active', dpadEngaged);

    const anyBtn =
      this.firePointers.size > 0 ||
      this.jumpPointers.size > 0 ||
      this.lockPointers.size > 0 ||
      this.slidePointers.size > 0 ||
      this.bombPointers.size > 0;
    this.clusterZone?.classList.toggle('is-active', anyBtn);

    this.btnFire?.classList.toggle('pressed', this.firePointers.size > 0);
    this.btnJump?.classList.toggle('pressed', this.jumpPointers.size > 0);
    this.btnLock?.classList.toggle('pressed', this.lockPointers.size > 0);
    this.btnSlide?.classList.toggle('pressed', this.slidePointers.size > 0);
    this.btnBomb?.classList.toggle('pressed', this.bombPointers.size > 0);
  }
}

export const retroController = new RetroController();
