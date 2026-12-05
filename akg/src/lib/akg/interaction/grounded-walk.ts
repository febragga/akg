import { Ray, Vector3 } from "three";
import { overlapCapsule, probeGround, sweepCapsule, walkUp, type Capsule, type CapsuleContact } from "./capsule-query.ts";
import type { SpatialQuery } from "./spatial-query.ts";

export type BodySettings = {
  height: number;
  eyeHeight: number;
  radius: number;
  skin: number;
  stepHeight: number;
  maxSlope: number;
  gravity: number;
  gravityEnabled: boolean;
};

export const architecturalBody: Readonly<BodySettings> = {
  height: 1.8, eyeHeight: 1.65, radius: 0.25, skin: 0.009, stepHeight: 0.2, maxSlope: 40,
  gravity: 9.81, gravityEnabled: true,
};
export const fixedStep = 1 / 120;
export type GroundStatus = "supported" | "falling" | "blocked" | "invalid" | "unknown";
const epsilon = 1e-7;

export function validBody(body: BodySettings) {
  const { height, eyeHeight, radius, skin, stepHeight, maxSlope, gravity } = body;
  return Number.isFinite(height + eyeHeight + radius + skin + stepHeight + maxSlope + gravity) &&
    height >= 0.01 && height <= 5 && radius >= 0.002 && 2 * radius <= height &&
    eyeHeight > 0 && eyeHeight <= height && skin >= 0.0001 && skin <= 0.15 * radius &&
    stepHeight >= 0 && stepHeight <= height / 2 && maxSlope >= 0 && maxSlope <= 65 && gravity > 0 && gravity <= 30;
}

export class GroundedWalk {
  feet: Vector3 | null = null;
  status: GroundStatus = "invalid";
  lastContact: CapsuleContact | null = null;
  iterations = 0;
  private lastSafe: Vector3 | null = null;
  private support: Vector3 | null = null;
  private velocity = 0;
  private time = 0;

  readonly index: SpatialQuery;
  readonly body: BodySettings;
  readonly partial: boolean;

  constructor(index: SpatialQuery, body: BodySettings, partial: boolean) {
    if (!validBody(body)) throw new Error("Dimensões da cápsula incompatíveis.");
    this.index = index;
    this.body = body;
    this.partial = partial;
  }

  get eye() { return this.feet?.clone().addScaledVector(walkUp, this.body.eyeHeight) ?? null; }
  get suspended() { return this.status === "invalid" || this.status === "unknown"; }
  get moving() { return this.status === "falling"; }
  pause() { this.time = 0; }
  private capsule(feet: Vector3): Capsule { return { feet, ...this.body }; }

  spawn(origin: Vector3, fromFloor = false) {
    const raw = origin.clone().addScaledVector(walkUp, fromFloor ? 2 * this.body.skin : -this.body.eyeHeight);
    const radius = this.body.radius;
    const offsets = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
    for (const [x, z] of offsets) {
      for (const lift of [0, this.body.stepHeight + 2 * this.body.skin]) {
        const candidate = new Vector3(x, 0, z).add(raw).addScaledVector(walkUp, lift);
        if (overlapCapsule(this.index, this.capsule(candidate))) continue;
        const floor = probeGround(this.index, this.capsule(candidate), fromFloor ?
          this.body.stepHeight + lift + 4 * this.body.skin : 2 * this.body.height, this.body.maxSlope);
        if (!floor || overlapCapsule(this.index, this.capsule(floor.feet))) continue;
        this.land(floor.feet, floor.hit);
        this.time = 0;
        return true;
      }
    }
    if (!this.feet) this.status = this.partial ? "unknown" : "invalid";
    return false;
  }

  recover() {
    if (this.lastSafe && this.spawn(this.lastSafe, true)) return true;
    this.feet = null;
    this.status = this.partial ? "unknown" : "invalid";
    this.velocity = 0;
    return false;
  }

  private land(feet: Vector3, hit: CapsuleContact) {
    this.feet = feet;
    if (hit.normal.dot(walkUp) >= Math.cos(this.body.maxSlope * Math.PI / 180) - epsilon) this.lastSafe = feet.clone();
    this.lastContact = hit;
    this.support = hit.surface;
    this.velocity = 0;
    this.status = "supported";
  }

  private stepUp(feet: Vector3, horizontal: Vector3) {
    const { skin, stepHeight, maxSlope } = this.body;
    if (stepHeight <= epsilon || horizontal.lengthSq() <= epsilon) return null;
    const lift = walkUp.clone().multiplyScalar(stepHeight + 2 * skin);
    if (sweepCapsule(this.index, this.capsule(feet), lift)) return null;
    const raised = feet.clone().add(lift);
    if (sweepCapsule(this.index, this.capsule(raised), horizontal)) return null;
    const destination = raised.add(horizontal);
    const floor = probeGround(this.index, this.capsule(destination), lift.length() + skin, maxSlope);
    if (!floor) return null;
    const rise = floor.feet.clone().sub(feet).dot(walkUp);
    const surfaceRise = floor.hit.point.clone().sub(feet).dot(walkUp) + skin;
    if (rise < -skin || rise > stepHeight + epsilon || surfaceRise > stepHeight + epsilon ||
      overlapCapsule(this.index, this.capsule(floor.feet))) return null;
    return floor;
  }

  private solve(movement: Vector3, fixed: number) {
    const feet = this.feet;
    if (!feet) return;
    if (overlapCapsule(this.index, this.capsule(feet))) {
      if (!this.spawn(feet, true)) this.recover();
      return;
    }
    const wasGrounded = this.support !== null;
    const minY = Math.cos(this.body.maxSlope * Math.PI / 180);
    const horizontal = movement.clone().multiplyScalar(fixed);
    const requested = horizontal.clone();
    if (this.support && requested.lengthSq() > epsilon) requested.projectOnPlane(this.support).setLength(horizontal.length());
    if (!wasGrounded && this.body.gravityEnabled) this.velocity = Math.max(-30, this.velocity - this.body.gravity * fixed);
    requested.addScaledVector(walkUp, this.velocity * fixed);
    const next = feet.clone();
    const blockedBy: Vector3[] = [];
    let blocked = false;

    for (let i = 0; i < 5 && requested.lengthSq() > epsilon * epsilon; i++) {
      this.iterations++;
      const hit = sweepCapsule(this.index, this.capsule(next), requested);
      if (!hit) { next.add(requested); break; }
      this.lastContact = hit;
      const support = hit.surface.dot(walkUp) >= minY - epsilon;
      if (!support) {
        if (wasGrounded && i === 0 && Math.abs(hit.surface.dot(walkUp)) < minY) {
          const stepped = this.stepUp(next, horizontal);
          if (stepped) { this.land(stepped.feet, stepped.hit); return; }
        }
        blocked = true;
      }
      next.addScaledVector(requested, Math.max(0, hit.time - epsilon / requested.length()));
      requested.multiplyScalar(1 - hit.time);
      const normal = hit.normal.clone();
      if (!support && hit.surface.dot(walkUp) >= -epsilon && (wasGrounded || requested.dot(walkUp) >= -epsilon)) {
        // Cap upward response against walls, corners and non-navigable ramps.
        normal.projectOnPlane(walkUp);
        if (normal.lengthSq() > epsilon) normal.normalize();
        else normal.copy(hit.normal);
      }
      blockedBy.push(normal);
      for (let pass = 0; pass < 3; pass++) {
        for (const contact of blockedBy) requested.addScaledVector(contact, -Math.min(0, requested.dot(contact)));
      }
      if (blockedBy.some((contact) => requested.dot(contact) < -epsilon)) break;
    }

    const floor = probeGround(this.index, this.capsule(next), wasGrounded ? this.body.stepHeight + 2 * this.body.skin :
      3 * this.body.skin, this.body.maxSlope);
    const residentSupport = !this.partial || Boolean(floor && this.index.raycast(
      new Ray(floor.feet.clone().addScaledVector(walkUp, this.body.skin), walkUp.clone().negate()),
      this.body.radius + this.body.skin));
    if (floor && residentSupport && !overlapCapsule(this.index, this.capsule(floor.feet))) {
      const obstacle = this.lastContact;
      this.land(floor.feet, floor.hit);
      if (blocked) { this.status = "blocked"; this.lastContact = obstacle; }
      return;
    }
    this.support = null;
    if (this.partial || !this.body.gravityEnabled) {
      if (this.lastSafe) this.feet = this.lastSafe.clone();
      this.velocity = 0;
      this.status = this.partial ? "unknown" : "invalid";
      return;
    }
    this.feet = next;
    this.status = "falling";
    const bottom = this.index.bounds.min.dot(walkUp) - Math.max(2 * this.body.height, 2);
    if (next.dot(walkUp) < bottom) {
      this.recover();
      this.status = "invalid";
    }
  }

  advance(delta: number, desiredVelocity: Vector3) {
    if (!Number.isFinite(delta) || delta < 0) return;
    if (!this.feet || this.suspended) return;
    this.index.resetMetrics();
    this.iterations = 0;
    this.time += Math.min(delta, 8 * fixedStep);
    const horizontal = desiredVelocity.clone().projectOnPlane(walkUp).clampLength(0, 18);
    for (let step = 0; step < 8 && this.time + 1e-10 >= fixedStep; step++) {
      this.time = Math.max(0, this.time - fixedStep);
      this.solve(horizontal, fixedStep);
      if (!this.feet || this.suspended) break;
    }
  }
}
