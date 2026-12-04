import { HomeLaunchpad } from "../src/features/home/home-launchpad";
import { publicRouteMetadata } from "./public-metadata";

export const metadata = publicRouteMetadata("/");

export default function Home() {
  return <HomeLaunchpad />;
}
