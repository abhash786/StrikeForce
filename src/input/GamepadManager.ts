export interface GamepadGameplayState {
  connected: boolean;
  mx: number; // -1, 0, 1
  my: number; // -1, 0, 1
  jump: boolean; // A / Cross
  shoot: boolean; // X / Square, B / Circle, R1, R2
  slide: boolean; // Y / Triangle
  bomb: boolean; // L1
  lock: boolean; // L2, Select/Back
  start: boolean; // Start / Options
}

export interface GamepadMenuState {
  connected: boolean;
  mx: number;
  my: number;
  leftJustPressed: boolean;
  rightJustPressed: boolean;
  upJustPressed: boolean;
  downJustPressed: boolean;
  confirmJustPressed: boolean; // Start or A/Cross
  backJustPressed: boolean; // B/Circle
  startJustPressed: boolean; // Start
}

class GamepadManager {
  private connectedIndices = new Set<number>();
  private lastActiveIndex: number | null = null;
  private primaryName = '';
  private initialized = false;

  private prevStart = false;
  private prevA = false;
  private prevB = false;
  private prevMx = 0;
  private prevMy = 0;

  private currentGameplay: GamepadGameplayState = {
    connected: false,
    mx: 0,
    my: 0,
    jump: false,
    shoot: false,
    slide: false,
    bomb: false,
    lock: false,
    start: false,
  };

  private currentMenu: GamepadMenuState = {
    connected: false,
    mx: 0,
    my: 0,
    leftJustPressed: false,
    rightJustPressed: false,
    upJustPressed: false,
    downJustPressed: false,
    confirmJustPressed: false,
    backJustPressed: false,
    startJustPressed: false,
  };

  public ensureListeners(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    window.addEventListener('gamepadconnected', (e: GamepadEvent) => {
      if (e.gamepad) {
        this.connectedIndices.add(e.gamepad.index);
        this.lastActiveIndex = e.gamepad.index;
        this.primaryName = e.gamepad.id || 'Gamepad';
      }
    });

    window.addEventListener('gamepaddisconnected', (e: GamepadEvent) => {
      if (e.gamepad) {
        this.connectedIndices.delete(e.gamepad.index);
        if (this.lastActiveIndex === e.gamepad.index) {
          this.lastActiveIndex = null;
        }
      }
      this.refreshConnectedSummary();
    });
  }

  private refreshConnectedSummary(): void {
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      this.connectedIndices.clear();
      for (const p of pads) {
        if (p && p.connected && (p.buttons.length >= 4 || p.axes.length >= 2)) {
          this.connectedIndices.add(p.index);
          if (!this.primaryName || this.lastActiveIndex === p.index) {
            this.primaryName = p.id || 'Gamepad';
          }
        }
      }
    } catch {
      // Ignore browser Gamepad API restrictions
    }
  }

  private isPressed(btn: GamepadButton | undefined, threshold = 0.25): boolean {
    if (!btn) return false;
    return Boolean(btn.pressed || (typeof btn.value === 'number' && btn.value > threshold));
  }

  private readPadState(p: Gamepad): {
    mx: number;
    my: number;
    jump: boolean;
    shoot: boolean;
    slide: boolean;
    bomb: boolean;
    lock: boolean;
    start: boolean;
    hasAnyInput: boolean;
  } {
    let mx = 0;
    let my = 0;

    // Left analog stick (axes 0, 1) with deadzone 0.32
    const ax0 = p.axes[0] ?? 0;
    const ax1 = p.axes[1] ?? 0;
    if (Math.abs(ax0) > 0.32) mx = Math.sign(ax0);
    if (Math.abs(ax1) > 0.32) my = Math.sign(ax1);

    // Some USB/Bluetooth drivers expose D-pad as POV hat switch on axis 9
    if (p.axes.length > 9) {
      const hat = p.axes[9];
      if (typeof hat === 'number' && hat >= -1.05 && hat <= 1.05) {
        // Standard HID hat encoding: -1=N, -0.714=NE, -0.429=E, -0.143=SE, 0.143=S, 0.429=SW, 0.714=W, 1.0=NW
        if (Math.abs(hat - -1.0) < 0.12) {
          my = -1;
        } else if (Math.abs(hat - -0.714) < 0.12) {
          mx = 1;
          my = -1;
        } else if (Math.abs(hat - -0.429) < 0.12) {
          mx = 1;
        } else if (Math.abs(hat - -0.143) < 0.12) {
          mx = 1;
          my = 1;
        } else if (Math.abs(hat - 0.143) < 0.12) {
          my = 1;
        } else if (Math.abs(hat - 0.429) < 0.12) {
          mx = -1;
          my = 1;
        } else if (Math.abs(hat - 0.714) < 0.12) {
          mx = -1;
        } else if (Math.abs(hat - 1.0) < 0.12) {
          mx = -1;
          my = -1;
        }
      }
    }

    // Standard D-pad buttons: 12=Up, 13=Down, 14=Left, 15=Right
    if (this.isPressed(p.buttons[14])) mx = -1;
    if (this.isPressed(p.buttons[15])) mx = 1;
    if (this.isPressed(p.buttons[12])) my = -1;
    if (this.isPressed(p.buttons[13])) my = 1;

    // Face & shoulder buttons per spec:
    // A/Cross (0): Jump
    // X/Square (2) | B/Circle (1) | R1 (5) | R2 (7): Fire
    // Y/Triangle (3): Slide
    // L1 (4): Bomb
    // L2 (6) | Select/Back (8): Aim Lock
    // Start/Options (9): Pause / Menu confirm
    const jump = this.isPressed(p.buttons[0]);
    const shoot =
      this.isPressed(p.buttons[2]) ||
      this.isPressed(p.buttons[1]) ||
      this.isPressed(p.buttons[5]) ||
      this.isPressed(p.buttons[7], 0.2);
    const slide = this.isPressed(p.buttons[3]);
    const bomb = this.isPressed(p.buttons[4]);
    const lock = this.isPressed(p.buttons[6], 0.2) || this.isPressed(p.buttons[8]);
    const start = this.isPressed(p.buttons[9]);

    const hasAnyInput = mx !== 0 || my !== 0 || jump || shoot || slide || bomb || lock || start;
    return { mx, my, jump, shoot, slide, bomb, lock, start, hasAnyInput };
  }

  public update(): void {
    this.ensureListeners();
    try {
      const rawPads = navigator.getGamepads ? navigator.getGamepads() : [];
      const validPads: Gamepad[] = [];
      for (const p of rawPads) {
        if (p && p.connected && (p.buttons.length >= 4 || p.axes.length >= 2)) {
          validPads.push(p);
        }
      }

      if (validPads.length === 0) {
        this.connectedIndices.clear();
        this.currentGameplay = {
          connected: false,
          mx: 0,
          my: 0,
          jump: false,
          shoot: false,
          slide: false,
          bomb: false,
          lock: false,
          start: false,
        };
        this.currentMenu = {
          connected: false,
          mx: 0,
          my: 0,
          leftJustPressed: false,
          rightJustPressed: false,
          upJustPressed: false,
          downJustPressed: false,
          confirmJustPressed: false,
          backJustPressed: false,
          startJustPressed: false,
        };
        this.prevStart = false;
        this.prevA = false;
        this.prevB = false;
        this.prevMx = 0;
        this.prevMy = 0;
        return;
      }

      // Prefer a pad that currently has active input, else lastActiveIndex, else first valid pad
      let chosen = validPads[0];
      let chosenState = this.readPadState(chosen);

      if (!chosenState.hasAnyInput && this.lastActiveIndex !== null) {
        const lastPad = validPads.find((p) => p.index === this.lastActiveIndex);
        if (lastPad) {
          chosen = lastPad;
          chosenState = this.readPadState(lastPad);
        }
      }

      for (const p of validPads) {
        const st = this.readPadState(p);
        if (st.hasAnyInput) {
          chosen = p;
          chosenState = st;
          this.lastActiveIndex = p.index;
          break;
        }
      }

      this.primaryName = chosen.id || 'Gamepad';
      this.currentGameplay = {
        connected: true,
        mx: chosenState.mx,
        my: chosenState.my,
        jump: chosenState.jump,
        shoot: chosenState.shoot,
        slide: chosenState.slide,
        bomb: chosenState.bomb,
        lock: chosenState.lock,
        start: chosenState.start,
      };

      const aDown = this.isPressed(chosen.buttons[0]);
      const bDown = this.isPressed(chosen.buttons[1]);
      const startDown = chosenState.start;

      this.currentMenu = {
        connected: true,
        mx: chosenState.mx,
        my: chosenState.my,
        leftJustPressed: chosenState.mx < 0 && this.prevMx >= 0,
        rightJustPressed: chosenState.mx > 0 && this.prevMx <= 0,
        upJustPressed: chosenState.my < 0 && this.prevMy >= 0,
        downJustPressed: chosenState.my > 0 && this.prevMy <= 0,
        confirmJustPressed: (startDown && !this.prevStart) || (aDown && !this.prevA),
        backJustPressed: bDown && !this.prevB,
        startJustPressed: startDown && !this.prevStart,
      };

      this.prevStart = startDown;
      this.prevA = aDown;
      this.prevB = bDown;
      this.prevMx = chosenState.mx;
      this.prevMy = chosenState.my;
    } catch {
      // Ignore browser Gamepad API errors
    }
  }

  public getGameplay(): GamepadGameplayState {
    return this.currentGameplay;
  }

  public getMenu(): GamepadMenuState {
    return this.currentMenu;
  }

  public isConnected(): boolean {
    return this.currentGameplay.connected;
  }

  public getPrimaryName(): string {
    return this.primaryName;
  }
}

export const gamepadManager = new GamepadManager();
