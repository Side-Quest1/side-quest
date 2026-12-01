import {SessionProvider} from "../session";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";

export default function Layout() {
  const [loaded, error] = useFonts({
    DMSans: require("../../../packages/ui/assets/DMSans.ttf"),
  });
  if (!loaded && !error) return null;
  return <SessionProvider><Stack screenOptions={{ headerShown: false }} /></SessionProvider>;
}
