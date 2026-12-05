import { Vector3, MathUtils } from "three";
import { axisNormals, type Point3 } from "../../geogen/inspection/sections.ts";
import { viewHeightAtDistance, type CameraPose } from "../../../features/viewer/scene/camera-state.ts";

export type WalkSettings = { speed: number; sensitivity: number; fov: number; eyeHeight: number };
export type WalkInput = { right: number; forward: number; vertical: number; fast?: boolean; lookX?: number; lookY?: number };

const up = new Vector3(...axisNormals.Z);

export function walkPose(pose: CameraPose, settings: WalkSettings, input: WalkInput, seconds: number, entry?: Point3): CameraPose {
  const position = entry ? new Vector3(...entry).addScaledVector(up, settings.eyeHeight) : new Vector3(...pose.position);
  const direction = new Vector3(...pose.target).sub(new Vector3(...pose.position)).normalize();
  const pitch = Math.asin(MathUtils.clamp(direction.dot(up), -1, 1));
  const horizontal = direction.addScaledVector(up, -Math.sin(pitch));
  if (horizontal.lengthSq() < 1e-10) horizontal.set(0, 0, -1);
  horizontal.normalize().applyAxisAngle(up, -(input.lookX ?? 0) * settings.sensitivity * 0.003);
  const right = horizontal.clone().cross(up);
  const offset = horizontal.clone().multiplyScalar(input.forward).addScaledVector(right, input.right).addScaledVector(up, input.vertical);
  const distance = settings.speed * (input.fast ? 3 : 1) * MathUtils.clamp(seconds, 0, 0.05);
  position.addScaledVector(offset.clampLength(0, 1), distance);
  const nextPitch = MathUtils.clamp(pitch - (input.lookY ?? 0) * settings.sensitivity * 0.003, -1.54, 1.54);
  const target = position.clone().addScaledVector(horizontal, Math.cos(nextPitch) * settings.speed)
    .addScaledVector(up, Math.sin(nextPitch) * settings.speed);
  return { position: position.toArray(), target: target.toArray(), up: up.toArray(),
    projection: "perspective", height: viewHeightAtDistance(settings.speed, settings.fov), verticalFovDeg: settings.fov };
}
