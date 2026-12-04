import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
} from "react";
import {
  ScrollView,
  FlatList,Animated,AccessibilityInfo,
  View,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  PanResponder,
  Linking,
  AppState,
  BackHandler,
  Share,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaView,
} from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {MobileSession} from "./session";
import { StatusBar } from "expo-status-bar";
import { LiveActivities } from "@sidequest/application/activities";
import { Button, Input, Text, useTheme } from "@sidequest/ui/native";
import { immersive, themes } from "@sidequest/ui";
import { DeviceAlerts, disconnectDevice } from "./device-alerts";
import { activityCode } from "@sidequest/application/share";
import Constants from "expo-constants";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { Image as ExpoImage } from "expo-image";

const Viewport = createContext<Set<() => void> | null>(null);
const ui: ComponentProps<typeof LiveActivities>["ui"] = {
  areaLocation:async()=>{
    const location=await import("expo-location");
    const permission=await location.requestForegroundPermissionsAsync();
    if(!permission.granted)throw Error("Location permission was declined. Enter your area manually.");
    const {coords}=await location.getCurrentPositionAsync({accuracy:location.Accuracy.Low});
    return {latitude:coords.latitude.toFixed(2),longitude:coords.longitude.toFixed(2)};
  },
  FeedList:function FeedList({header,ids,render,footer}){
    const viewport=useContext(Viewport);
    return <FlatList style={{flex:1}} data={ids} keyExtractor={id=>id} initialNumToRender={4} windowSize={5}
      renderItem={({item})=><View style={{paddingVertical:16}}>{render(item)}</View>}
      ListHeaderComponent={<View>{header}</View>} ListFooterComponent={<View>{footer}</View>}
      onScroll={()=>viewport?.forEach(check=>check())} scrollEventThrottle={180} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20}}/>;
  },
  storage: AsyncStorage,
  GroupBody: ({ open, children }) => <View style={{ display: open ? "flex" : "none" }}>{children}</View>,
  CalendarDays: function CalendarDays({ days, selected, choose }) {
    const { theme } = useTheme();
    return <View style={{ flexDirection: "row", flexWrap: "wrap" }}>{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => <Text key={day} style={{ width: "14.2857%", textAlign: "center", color: theme.textSecondary, fontSize: 12 }}>{day}</Text>)}{days.map((day, i) => <View key={i} style={{ width: "14.2857%", padding: 2 }}>{day !== null && <Pressable accessibilityRole="button" accessibilityLabel={`Day ${day}`} accessibilityState={{ selected: day === selected }} onPress={() => choose(day)} style={{ minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: day === selected ? theme.surfaceSecondary : theme.surface }}><Text style={{ color: theme.textPrimary }}>{day}</Text></Pressable>}</View>)}</View>;
  },
  DeviceAlerts,
  disconnectDevice,
  Exposure: function Exposure({ children, visible }) {
    const viewport = useContext(Viewport),
      ref = useRef<ComponentRef<typeof View>>(null),
      seen = useRef(false);
    const { height } = useWindowDimensions();
    useEffect(() => {
      if (!viewport || seen.current) return;
      let active = true;
      const check = () =>
        ref.current?.measureInWindow((_x, y, _w, h) => {
          if (
            active &&
            !seen.current &&
            AppState.currentState === "active" &&
            h > 0 &&
            Math.min(height - 70, y + h) - Math.max(y, 0) >= h * 0.25
          ) {
            seen.current = true;
            viewport.delete(check);
            visible();
          }
        });
      viewport.add(check);
      check();
      return () => {
        active = false;
        viewport.delete(check);
      };
    }, [height, visible, viewport]);
    return (
      <View ref={ref} collapsable={false}>
        {children}
      </View>
    );
  },
  Heading: function Heading({ children }) {
    const { theme } = useTheme();
    return (
      <Text
        accessibilityRole="header"
        style={{
          color: theme.textPrimary,
          fontSize: 28,
          fontFamily:"DMSans",
          fontWeight: "500",
          lineHeight: 36,
        }}
      >
        {children}
      </Text>
    );
  },
  Location: function Location({ children }) {
    const { theme } = useTheme();
    return <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View accessible={false} style={{ width: 16, height: 16 }}>
        <View style={{ position: "absolute", left: 4, top: 4, width: 8, height: 8, borderLeftWidth: 1.5, borderTopWidth: 1.5, borderColor: theme.textSecondary, borderTopLeftRadius: 4 }} />
        <View style={{ position: "absolute", left: 1, bottom: 0, width: 6, height: 6, borderWidth: 1.5, borderRadius: 3, borderColor: theme.textSecondary, backgroundColor: theme.surface }} />
        <View style={{ position: "absolute", right: 0, top: 1, width: 6, height: 6, borderWidth: 1.5, borderRadius: 3, borderColor: theme.textSecondary, backgroundColor: theme.surface }} />
      </View>
      <Text style={{ flex: 1, color: theme.textSecondary, fontSize: 14, lineHeight: 20 }}>{children}</Text>
    </View>;
  },
  Cover: function Photo({ title, kicker, subtitle, image, variant, children }) {
    const [failed, setFailed] = useState<string>();
    return (
    <View style={{ minHeight: variant === "feed" ? 360 : variant === "detail" ? 370 : variant === "compact" ? 180 : 260, justifyContent: "flex-end", backgroundColor: immersive.photoBackground, borderRadius: 16, overflow: "hidden" }}>
      <ExpoImage source={image && image !== failed ? { uri: image } : require("../../packages/ui/assets/trail.jpg")} placeholder={require("../../packages/ui/assets/trail.jpg")} contentFit="cover" cachePolicy="memory-disk" onError={() => setFailed(image)} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      <View style={{ padding: 20, gap: 12, backgroundColor: immersive.photoScrim }}>
        <Text
          style={{
            color: "#C8F169",
            fontWeight: "500",
            fontSize: 14,
          }}
        >
          {kicker}
        </Text>
        <Text
          accessibilityRole="header"
          style={{
            color: "white",
            fontWeight: "500",
            fontSize: 32,
            fontFamily:"DMSans",
            lineHeight: 40,
          }}
        >
          {title}
        </Text>
        <Text style={{ color: immersive.photoText }}>{subtitle}</Text>
        {children}
      </View>
    </View>
    );
  },
  Choices: function Choices({ label, values, labels, current, choose }) {
    const { theme } = useTheme();
    return (
      <View style={{ gap: 8 }}>
        <Text style={{ color: theme.textPrimary, fontWeight: "500" }}>
          {label}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {values.map((v, i) => {
            const selected = v === current || !!labels?.[i]?.startsWith("✓");
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected }}
                key={v}
                onPress={() => choose(v)}
                style={({ pressed }) => ({
                  minHeight: 44,
                  justifyContent: "center",
                  opacity: pressed ? 0.75 : 1,
                  paddingHorizontal: 16,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: selected ? theme.surfaceSecondary : theme.surface,
                })}
              >
                <Text
                  style={{ color: theme.textPrimary }}
                >
                  {labels?.[i] ?? v}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  },
  PhotoMap: function PhotoMap({ pins, selected, choose, title }) {
    const { theme } = useTheme();
    const camera = useRef<MapView>(null);
    const first = pins[0];
    const configured = Platform.OS === "android" ? Constants.expoConfig?.extra?.googleMaps?.android :
      Constants.expoConfig?.extra?.googleMaps?.ios;
    useEffect(() => {
      if (!configured || !first) return;
      if (pins.every(pin => pin.latitude === first.latitude && pin.longitude === first.longitude)) {
        camera.current?.setCamera({ center: first, zoom: 13 });
      } else camera.current?.fitToCoordinates(pins, { edgePadding: { top: 60, left: 45, bottom: 60, right: 45 }, animated: false });
    }, [configured, first, pins]);
    const [mapReady, setMapReady] = useState(false);
    const card = (pin: (typeof pins)[number]) => <View style={{
      width: 52, height: 52, padding: 2, borderWidth: 2, borderRadius: 15, overflow: "hidden",
      backgroundColor: immersive.photoBackground, borderColor: pin.id === selected ? "#C8F169" : immersive.photoText,
    }}><ExpoImage source={{ uri: pin.image }} placeholder={require("../../packages/ui/assets/trail.jpg")}
      style={{ flex: 1, borderRadius: 10 }} contentFit="cover" /></View>;
    if (configured) return <MapView ref={camera} provider={PROVIDER_GOOGLE}
      style={{ flex: 1 }} accessibilityLabel={title} userInterfaceStyle={theme.background === themes.dark.background ? "dark" : "light"}
      initialRegion={{ latitude: first?.latitude ?? 17.39, longitude: first?.longitude ?? 78.47, latitudeDelta: .11, longitudeDelta: .11 }}
      onMapReady={() => setMapReady(true)} showsMyLocationButton={false} showsUserLocation={false}
    >{pins.map(pin => <Marker key={pin.id} coordinate={pin} title={pin.title} zIndex={pin.id === selected ? 2 : 1}
      onPress={() => choose(pin.id)} tracksViewChanges={!mapReady}>{card(pin)}</Marker>)}</MapView>;
    const scale = Math.max(.035, ...pins.map(pin => Math.max(Math.abs(pin.latitude - (first?.latitude ?? 0)), Math.abs(pin.longitude - (first?.longitude ?? 0)))));
    return <View style={{ flex: 1, backgroundColor: immersive.mapDark }}>
      {pins.slice(0, 16).map(pin => <Pressable key={pin.id} accessibilityRole="button" accessibilityLabel={pin.title}
        accessibilityState={{ selected: pin.id === selected }} onPress={() => choose(pin.id)}
        style={{ position: "absolute", left: `${46 + (pin.longitude - (first?.longitude ?? 0)) * 32 / scale}%`,
          top: `${33 - (pin.latitude - (first?.latitude ?? 0)) * 23 / scale}%`, zIndex: pin.id === selected ? 2 : 1 }}>
        {card(pin)}
      </Pressable>)}
      <Text style={{ position: "absolute", left: 16, bottom: 38, color: immersive.photoText }}>
        {pins.length ? "Approximate areas · Map preview" : "No mapped quests in this selection"}
      </Text>
    </View>;
  },
  DiscoverStage: function DiscoverStage({ map, children, snap, changeSnap }) {
    const { theme } = useTheme();
    const { height } = useWindowDimensions();
    const swipe = PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 12,
      onPanResponderRelease: (_, gesture) => {
        if (Math.abs(gesture.dy) > 32) changeSnap(snap + (gesture.dy < 0 ? 1 : -1));
      },
    });
    return <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
      <View style={{ height: snap === 2 ? 96 : snap === 1 ? Math.max(220, height * .37) : Math.max(300, height * .57) }}>
        {map}
      </View>
      <View style={{ marginTop: -22, paddingHorizontal: 16, paddingBottom: 24, borderRadius: 22,
        backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }}>
        <Pressable {...swipe.panHandlers} accessibilityRole="button"
          accessibilityLabel={snap < 2 ? "Expand discovery sheet" : "Collapse discovery sheet"}
          onPress={() => changeSnap(snap === 2 ? 0 : snap + 1)}
          style={{ minHeight: immersive.touchTarget, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 40, height: 4, borderRadius: 4, backgroundColor: theme.textMuted }} />
        </Pressable>
        {children}
      </View>
    </ScrollView>;
  },
  FeedSummary: ({ spots, groupSize, host }) => <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
    <View accessibilityLabel={`${groupSize} participants`} style={{ flexDirection: "row", paddingLeft: 6 }}>
      {Array.from({ length: Math.min(3, Math.max(0, groupSize)) }, (_, index) =>
        <View key={index} importantForAccessibility="no" style={{ width: 32, height: 32, marginLeft: -6, borderRadius: 16, borderWidth: 2,
          borderColor: immersive.photoBackground, backgroundColor: "#DDE7D4", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: immersive.photoBackground }}>{index === 0 ? host?.slice(0, 1).toUpperCase() || "●" : "●"}</Text>
        </View>)}
      {groupSize > 3 && <Text style={{ color: immersive.photoText, marginLeft: 4 }}>+{groupSize - 3}</Text>}
    </View>
    <Text style={{ color: "#C8F169", fontWeight: "600" }}>{spots === 0 ? "Full" : `${spots} ${spots === 1 ? "spot" : "spots"} left`}</Text>
  </View>,
  FeedActions: ({ children }) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>,
  SwipePane: function SwipePane({ children, previous, next }) {
    const swipe = PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx < -46) next();
        else if (gesture.dx > 46) previous();
      },
    });
    return <View {...swipe.panHandlers}>{children}</View>;
  },
  InterestTiles: ({ options, selected, toggle }) => <View style={{ gap: 10 }}>
    <Text accessibilityRole="header">What sounds good lately?</Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map(option => <Pressable key={option.id} accessibilityRole="button"
        accessibilityState={{ selected: selected.includes(option.id) }} onPress={() => toggle(option.id)}
        style={{ flexBasis: "46%", flexGrow: 1, minHeight: 96, justifyContent: "flex-end", overflow: "hidden",
          borderRadius: 12, borderWidth: 2, borderColor: selected.includes(option.id) ? "#C8F169" : "transparent", backgroundColor: immersive.photoBackground }}>
        <ExpoImage source={{ uri: option.image }} placeholder={require("../../packages/ui/assets/trail.jpg")}
          style={{ position: "absolute", inset: 0 }} contentFit="cover" />
        <Text style={{ color: immersive.photoText, padding: 8, backgroundColor: immersive.photoScrim }}>{option.label}</Text>
      </Pressable>)}
    </View>
  </View>,
  CreateStage: function CreateStage({ step, total, preview, children }) {
    const { theme } = useTheme();
    return <View style={{ gap: 16 }}>
      <View accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: step, text: `Step ${step} of ${total}` }} style={{ gap: 8 }}>
        <Text style={{ color: theme.textSecondary }}>Step {step} of {total}</Text>
        <View style={{ height: 6, backgroundColor: theme.surfaceSecondary, borderRadius: 3 }}>
          <View style={{ width: `${step / total * 100}%`, height: 6, backgroundColor: theme.primary, borderRadius: 3 }} />
        </View>
      </View>
      {children}
      {preview}
    </View>;
  },
  DetailMap: ({ children }) => <View style={{ height: 250, borderRadius: 16, overflow: "hidden" }}>{children}</View>,
  ChatStage: function ChatStage({ image, children }) {
    const { theme } = useTheme();
    const [error, setError] = useState(false);
    return <View style={{ overflow: "hidden", borderRadius: 20, paddingTop: 96, backgroundColor: immersive.photoBackground }}>
      <ExpoImage source={image && !error ? { uri: image } : require("../../packages/ui/assets/trail.jpg")}
        contentFit="cover" blurRadius={10} onError={() => setError(true)}
        style={{ position: "absolute", inset: 0 }} />
      <View style={{ gap: 12, padding: 16, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: theme.surface }}>
        {children}
      </View>
    </View>;
  },
  AreaMap: ({ item }) => {
    const lat =
        (Math.max(-85, Math.min(85, Number(item.latitude))) * Math.PI) / 180,
      lon = Number(item.longitude);
    const x = ((lon + 180) / 360) * 4096,
      y = ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * 4096;
    return (
      <View style={{ alignItems: "center", gap: 4 }}>
        <View accessibilityLabel={"Approximate area of " + item.title} style={{ width: 256, height: 256, position: "relative", overflow: "hidden", backgroundColor: "#E8EBDD" }}>
          <ExpoImage
            source={{
              uri:
                "https://tile.openstreetmap.org/12/" +
                (Math.floor(x) % 4096) +
                "/" +
                Math.floor(y) +
                ".png",
              headers: { "User-Agent": "SideQuest activity discovery" },
            }}
            contentFit="cover"
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
          />
          <View
            style={{
              position: "absolute",
              left: Math.max(0, (x % 1) * 256 - 6),
              top: Math.max(0, (y % 1) * 256 - 6),
              width: 14,
              height: 14,
              backgroundColor: "#172B25",
              borderColor: "#C8F169",
              borderWidth: 3,
              borderRadius: 7,
            }}
          />
        </View>
        <Button
          onPress={() =>
            void Linking.openURL(
              "https://www.openstreetmap.org/?mlat=" +
                item.latitude +
                "&mlon=" +
                lon,
            )
          }
        >
          © OpenStreetMap contributors
        </Button>
      </View>
    );
  },
  Links: function Links({ item }) {
    const [code, setCode] = useState<boolean[][]>();
    const url =
      (process.env.EXPO_PUBLIC_WEB_ORIGIN?.replace(/\/$/, "") ??
        "sidequest:/") +
      "/activity/" +
      item.id;
    return (
      <View style={{ gap: 8 }}>
        <Button onPress={() => void Share.share({ message: url })}>
          Share activity
        </Button>
        <Button onPress={() => setCode(code ? undefined : activityCode(url))}>
          {code ? "Hide QR code" : "Show QR code"}
        </Button>
        {code && (
          <View
            accessible
            accessibilityLabel="Scannable activity link"
            style={{
              alignSelf: "flex-start",
              backgroundColor: "white",
              padding: 16,
            }}
          >
            {code.map((row, y) => (
              <View key={y} style={{ flexDirection: "row" }}>
                {row.map((dark, x) => (
                  <View
                    key={x}
                    style={{
                      width: 4,
                      height: 4,
                      backgroundColor: dark ? "black" : "white",
                    }}
                  />
                ))}
              </View>
            ))}
          </View>
        )}
        <Button
          onPress={() =>
            void Linking.openURL(
              "https://www.openstreetmap.org/search?query=" +
                encodeURIComponent(item.area),
            )
          }
        >
          Map of area
        </Button>
      </View>
    );
  },
  Screen: function Screen({ children, footer, back, virtualized, contentKey }) {
    const [viewport] = useState(() => new Set<() => void>());
    const entrance = useRef(new Animated.Value(1)).current;
    useEffect(() => {
      if (!back) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [back]);
    useEffect(() => {
      let active = true;
      void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
        if (!active || reduced) return;
        entrance.setValue(0);
        Animated.timing(entrance, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }).start();
      });
      return () => {
        active = false;
        entrance.stopAnimation();
      };
    }, [contentKey, entrance]);
    return (
      <Viewport.Provider value={viewport}>
        <View style={{ flex: 1 }}>
          {back && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={back}
              style={({ pressed }) => ({
                alignSelf: "flex-start",
                marginHorizontal: 20,
                marginTop: 12,
                minHeight: 40,
                justifyContent: "center",
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text style={{ color: "#397B53", fontWeight: "500" }}>← Back</Text>
            </Pressable>
          )}
          <Animated.View style={{ flex: 1, opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }}>
          {virtualized?children:<ScrollView
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            onScroll={() => viewport.forEach((check) => check())}
            scrollEventThrottle={180}
            contentContainerStyle={{ padding: 20 }}
          >
            {children}
          </ScrollView>}
          </Animated.View>
          {footer}
        </View>
      </Viewport.Provider>
    );
  },
  Theme: function Theme() {
    const { mode, setMode } = useTheme();
    return (
      <Button
        onPress={() =>
          setMode(
            mode === "system" ? "light" : mode === "light" ? "dark" : "system",
          )
        }
      >
        Theme · {mode}
      </Button>
    );
  },
  Nav: function Navigation({ current, choose }) {
    const { theme } = useTheme();
    return (
      <View
        style={{
          flexDirection: "row",
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          padding: 4,
          borderWidth: 1,
          borderColor: theme.border,
          backgroundColor: theme.surface,
          // SafeAreaView already supplies the bottom gesture inset.
          gap: 4,
        }}
      >
        {["Discover", "My Activities", "Create", "Alerts", "Profile"].map(
          (tab) => (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === current }}
              onPress={() => choose(tab)}
              style={{
                flex: 1,
                minHeight: 56,
                minWidth: 0,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: tab === "Create" ? "#C8F169" : tab === current ? theme.surfaceSecondary : "transparent",
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "500",
                  textAlign: "center",
                  color:
                    tab === "Create"
                      ? "#172B25"
                      : tab === current
                        ? theme.textPrimary
                        : theme.textSecondary,
                }}
              >
                {tab === "My Activities" ? "Quests" : tab}
              </Text>
            </Pressable>
          ),
        )}
      </View>
    );
  },
  Section: ({ children }) => (
    <View style={{ gap: 16, paddingVertical: 8 }}>{children}</View>
  ),
  Label: function Label({ children }) {
    const { theme } = useTheme();
    return <Text style={{ color: theme.textPrimary,fontFamily:"DMSans",fontSize:16,lineHeight:24 }}>{children}</Text>;
  },
  Field: ({ label, value, change, secret }) => (
    <View style={{gap:4}}><ui.Label>{label}</ui.Label><Input
      accessibilityLabel={label}
      placeholder={label}
      value={value}
      autoCapitalize="none"
      secureTextEntry={secret}
      onChangeText={change}
    /></View>
  ),
  Action: ({ label, press, disabled, expanded }) => (
    <Button onPress={press} disabled={disabled} accessibilityState={{ disabled, expanded }}>
      {label}
    </Button>
  ),
};
export default function Connected({
  initialActivityId,
}: {
  initialActivityId?: string;
}) {
  const { theme } = useTheme();
  const {db,authError}=useContext(MobileSession);
  const activityId=initialActivityId;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={theme === themes.dark ? "light" : "dark"} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {authError ? <ui.Label>{authError}</ui.Label> : null}
        <LiveActivities
          db={db}
          ui={ui}
          redirectTo="sidequest://auth/callback"
          activityId={activityId}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
