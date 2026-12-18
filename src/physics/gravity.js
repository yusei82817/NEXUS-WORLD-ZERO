/**
 * Deterministic vertical character physics.
 * Uses a fixed 120 Hz semi-implicit Euler step to keep falling and jumping
 * stable across variable render frame rates.
 */
export function createGravityBody({
  y = 0,
  gravity = 24,
  terminalVelocity = -48,
  jumpSpeed = 8.2,
  fixedStep = 1 / 120,
  maxStepHeight = 0.65,
  groundSnapDistance = 0.18
} = {}) {
  return {
    y,
    velocityY: 0,
    onGround: true,
    gravity,
    terminalVelocity,
    jumpSpeed,
    fixedStep,
    maxStepHeight,
    groundSnapDistance,
    accumulator: 0
  };
}

export function jumpVerticalBody(body) {
  if (!body.onGround) return false;
  body.velocityY = body.jumpSpeed;
  body.onGround = false;
  body.accumulator = 0;
  return true;
}

export function stepVerticalBody(body, terrainY, frameDelta) {
  if (!Number.isFinite(terrainY) || !Number.isFinite(frameDelta)) return body.y;

  // Avoid a giant physics step after tab suspension or a frame hitch.
  body.accumulator += Math.min(Math.max(frameDelta, 0), 0.05);
  let steps = 0;
  const maxSteps = 8;

  while (body.accumulator >= body.fixedStep && steps < maxSteps) {
    const dt = body.fixedStep;

    if (body.onGround) {
      const heightDelta = terrainY - body.y;
      if (heightDelta > 0 && heightDelta <= body.maxStepHeight) {
        body.y = terrainY;
        body.velocityY = 0;
      } else if (heightDelta < -body.groundSnapDistance) {
        body.onGround = false;
        body.velocityY = 0;
      } else if (heightDelta <= 0) {
        body.y = terrainY;
        body.velocityY = 0;
      }
    }

    if (!body.onGround) {
      body.velocityY = Math.max(
        body.velocityY - body.gravity * dt,
        body.terminalVelocity
      );
      body.y += body.velocityY * dt;

      if (body.y <= terrainY) {
        body.y = terrainY;
        body.velocityY = 0;
        body.onGround = true;
      }
    }

    body.accumulator -= dt;
    steps++;
  }

  // Retain only sub-step remainder. Never carry an unbounded backlog.
  if (steps === maxSteps && body.accumulator >= body.fixedStep) {
    body.accumulator %= body.fixedStep;
  }
  return body.y;
}
