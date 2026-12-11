import type { UnifiedInputState } from '../types/game';

export class UnifiedInputController {
  public readonly state: UnifiedInputState = {
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    primaryHeld: false,
    secondaryHeld: false,
    leftHeld: false,
    rightHeld: false,
    upHeld: false,
    downHeld: false,
    primaryJustPressed: false,
    secondaryJustPressed: false,
    leftJustPressed: false,
    rightJustPressed: false,
    upJustPressed: false,
    downJustPressed: false,
    primaryBuffer: 0,
    secondaryBuffer: 0,
    pointerTap: null,
  };

  private keys = new Set<string>();
  private virtualStickX = 0;
  private virtualStickY = 0;
  private virtualPrimary = false;
  private virtualSecondary = false;
  private virtualLeft = false;
  private virtualRight = false;
  private mousePrimary = false;
  private mouseSecondary = false;
  private mouseDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pendingAimX = 0;
  private pendingAimY = 0;
  private wheelAccumulator = 0;
  private pointerLockRequested = false;
  private canvasEl: HTMLCanvasElement | null = null;
  private attached = false;

  public consumeWheelDelta(): number {
    const val = this.wheelAccumulator;
    this.wheelAccumulator = 0;
    return val;
  }

  public isKeyDown(code: string): boolean {
    return this.keys.has(code);
  }

  public setPointerLockMode(enabled: boolean): void {
    this.pointerLockRequested = enabled;
    if (!enabled && typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // ignore
      }
    }
  }

  public attachCanvas(canvas: HTMLCanvasElement): void {
    this.detachCanvas();
    this.canvasEl = canvas;
    canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    canvas.addEventListener('pointermove', this.handleCanvasPointerMove);
    canvas.addEventListener('pointerup', this.handleCanvasPointerUp);
    canvas.addEventListener('pointercancel', this.handleCanvasPointerUp);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  public detachCanvas(): void {
    if (!this.canvasEl) return;
    this.canvasEl.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvasEl.removeEventListener('pointermove', this.handleCanvasPointerMove);
    this.canvasEl.removeEventListener('pointerup', this.handleCanvasPointerUp);
    this.canvasEl.removeEventListener('pointercancel', this.handleCanvasPointerUp);
    this.canvasEl.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvasEl.removeEventListener('wheel', this.handleWheel);
    this.canvasEl = null;
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.wheelAccumulator += Math.sign(e.deltaY);
  };

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.mouseDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (e.button === 0) {
        if (!this.mousePrimary) {
          this.state.primaryJustPressed = true;
          this.state.primaryBuffer = 0.14;
        }
        this.mousePrimary = true;
      } else if (e.button === 2) {
        if (!this.mouseSecondary) {
          this.state.secondaryJustPressed = true;
          this.state.secondaryBuffer = 0.14;
        }
        this.mouseSecondary = true;
      }

      if (
        this.pointerLockRequested &&
        this.canvasEl &&
        typeof document !== 'undefined' &&
        document.pointerLockElement !== this.canvasEl &&
        typeof this.canvasEl.requestPointerLock === 'function'
      ) {
        try {
          const maybePromise = this.canvasEl.requestPointerLock() as unknown as Promise<void> | undefined;
          maybePromise?.catch?.(() => {});
        } catch {
          // Fallback to drag-aim seamlessly if iframe blocks pointer lock
        }
      }
      this.recomputeAxes();
    }
  };

  private handleCanvasPointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    const isLocked =
      typeof document !== 'undefined' &&
      this.canvasEl !== null &&
      document.pointerLockElement === this.canvasEl;

    if (isLocked) {
      this.pendingAimX += e.movementX * 0.085;
      this.pendingAimY += e.movementY * 0.085;
    } else if (this.mouseDragging || this.pointerLockRequested) {
      // Smooth hover-look when FPS mode is active or drag-orbit in any 3D game
      const dx = this.lastPointerX ? e.clientX - this.lastPointerX : e.movementX || 0;
      const dy = this.lastPointerY ? e.clientY - this.lastPointerY : e.movementY || 0;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const gain = this.mouseDragging ? 0.11 : 0.055;
      if (Math.abs(dx) < 120 && Math.abs(dy) < 120) {
        this.pendingAimX += dx * gain;
        this.pendingAimY += dy * gain;
      }
    }
    this.state.aimX = Math.max(-4, Math.min(4, this.pendingAimX));
    this.state.aimY = Math.max(-4, Math.min(4, this.pendingAimY));
  };

  private handleCanvasPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') {
      this.mouseDragging = false;
      if (e.button === 0) this.mousePrimary = false;
      if (e.button === 2) this.mouseSecondary = false;
      this.recomputeAxes();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    const alreadyDown = this.keys.has(code);
    this.keys.add(code);

    if (!alreadyDown) {
      if (code === 'Space' || code === 'KeyJ' || code === 'KeyZ' || code === 'Enter') {
        this.state.primaryJustPressed = true;
        this.state.primaryBuffer = 0.14;
      }
      if (
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'KeyK' ||
        code === 'KeyX' ||
        code === 'KeyR'
      ) {
        this.state.secondaryJustPressed = true;
        this.state.secondaryBuffer = 0.14;
      }
      if (code === 'ArrowLeft' || code === 'KeyA') {
        this.state.leftJustPressed = true;
      }
      if (code === 'ArrowRight' || code === 'KeyD') {
        this.state.rightJustPressed = true;
      }
      if (code === 'ArrowUp' || code === 'KeyW') {
        this.state.upJustPressed = true;
      }
      if (code === 'ArrowDown' || code === 'KeyS') {
        this.state.downJustPressed = true;
      }
    }
    this.recomputeAxes();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    this.recomputeAxes();
  };

  private handleWindowPointerUp = (): void => {
    if (this.mousePrimary || this.mouseSecondary || this.mouseDragging) {
      this.mousePrimary = false;
      this.mouseSecondary = false;
      this.mouseDragging = false;
      this.recomputeAxes();
    }
  };

  private handleBlur = (): void => {
    this.clearAll();
  };

  public attach(): void {
    if (this.attached || typeof window === 'undefined') return;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointerup', this.handleWindowPointerUp);
    window.addEventListener('blur', this.handleBlur);
    this.attached = true;
  }

  public detach(): void {
    this.detachCanvas();
    if (!this.attached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('blur', this.handleBlur);
    this.attached = false;
  }

  public clearAll(): void {
    this.keys.clear();
    this.virtualStickX = 0;
    this.virtualStickY = 0;
    this.virtualPrimary = false;
    this.virtualSecondary = false;
    this.virtualLeft = false;
    this.virtualRight = false;
    this.mousePrimary = false;
    this.mouseSecondary = false;
    this.mouseDragging = false;
    this.pendingAimX = 0;
    this.pendingAimY = 0;
    this.wheelAccumulator = 0;
    this.state.aimX = 0;
    this.state.aimY = 0;
    this.state.pointerTap = null;
    this.recomputeAxes();
  }

  public setVirtualStick(x: number, y: number): void {
    const prevLeft = this.virtualStickX < -0.45;
    const prevRight = this.virtualStickX > 0.45;
    this.virtualStickX = Math.max(-1, Math.min(1, x));
    this.virtualStickY = Math.max(-1, Math.min(1, y));
    if (!prevLeft && this.virtualStickX < -0.45) {
      this.state.leftJustPressed = true;
    }
    if (!prevRight && this.virtualStickX > 0.45) {
      this.state.rightJustPressed = true;
    }
    this.recomputeAxes();
  }

  public setVirtualAction(which: 'primary' | 'secondary', down: boolean): void {
    if (which === 'primary') {
      if (down && !this.virtualPrimary) {
        this.state.primaryJustPressed = true;
        this.state.primaryBuffer = 0.14;
      }
      this.virtualPrimary = down;
    } else {
      if (down && !this.virtualSecondary) {
        this.state.secondaryJustPressed = true;
        this.state.secondaryBuffer = 0.14;
      }
      this.virtualSecondary = down;
    }
    this.recomputeAxes();
  }

  public setVirtualDirectional(dir: 'left' | 'right', down: boolean): void {
    if (dir === 'left') {
      if (down && !this.virtualLeft) this.state.leftJustPressed = true;
      this.virtualLeft = down;
    } else {
      if (down && !this.virtualRight) this.state.rightJustPressed = true;
      this.virtualRight = down;
    }
    this.recomputeAxes();
  }

  public triggerPointerTap(nx: number, ny: number): void {
    this.state.pointerTap = { x: nx, y: ny };
  }

  public recomputeAxes(): void {
    const kLeft = this.keys.has('ArrowLeft') || this.keys.has('KeyA') || this.virtualLeft;
    const kRight = this.keys.has('ArrowRight') || this.keys.has('KeyD') || this.virtualRight;
    const kUp = this.keys.has('ArrowUp') || this.keys.has('KeyW');
    const kDown = this.keys.has('ArrowDown') || this.keys.has('KeyS');

    const keyX = (kRight ? 1 : 0) - (kLeft ? 1 : 0);
    const keyY = (kUp ? 1 : 0) - (kDown ? 1 : 0);

    this.state.moveX =
      Math.abs(this.virtualStickX) > 0.04 ? this.virtualStickX : keyX;
    this.state.moveY =
      Math.abs(this.virtualStickY) > 0.04 ? this.virtualStickY : keyY;

    this.state.leftHeld = kLeft || this.virtualStickX < -0.35;
    this.state.rightHeld = kRight || this.virtualStickX > 0.35;
    this.state.upHeld = kUp || this.virtualStickY > 0.35;
    this.state.downHeld = kDown || this.virtualStickY < -0.35;

    this.state.primaryHeld =
      this.virtualPrimary ||
      this.mousePrimary ||
      this.keys.has('Space') ||
      this.keys.has('KeyJ') ||
      this.keys.has('KeyZ');
    this.state.secondaryHeld =
      this.virtualSecondary ||
      this.mouseSecondary ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('KeyK') ||
      this.keys.has('KeyX');
  }

  public endFrame(dt: number): void {
    this.state.primaryJustPressed = false;
    this.state.secondaryJustPressed = false;
    this.state.leftJustPressed = false;
    this.state.rightJustPressed = false;
    this.state.upJustPressed = false;
    this.state.downJustPressed = false;
    this.state.pointerTap = null;
    this.pendingAimX = 0;
    this.pendingAimY = 0;
    this.state.aimX = 0;
    this.state.aimY = 0;
    if (this.state.primaryBuffer > 0) {
      this.state.primaryBuffer = Math.max(0, this.state.primaryBuffer - dt);
    }
    if (this.state.secondaryBuffer > 0) {
      this.state.secondaryBuffer = Math.max(0, this.state.secondaryBuffer - dt);
    }
  }
}
