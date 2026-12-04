import { Viewer } from "../../src/features/viewer/viewer";
import { publicRouteMetadata } from "../public-metadata";

export const metadata = publicRouteMetadata("/viewer", "Visualizador");

export default function ViewerPage() {
  return <Viewer />;
}
