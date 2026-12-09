import { Icon } from "@getpaseo/plugin/client/ui";
import { memo, useEffect } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import type { ClassifiedStatus } from "../domain/agents";
import type { SidebarPalette } from "../theme";

// web 上 Animated 不支持原生驱动，会退回 JS；原生端走 UI 线程。
const USE_NATIVE_DRIVER = Platform.OS !== "web";

/** 一个模块级循环动画：首个使用者挂载时启动，最后一个卸载时停止并复位。 */
class SharedLoop {
  readonly value = new Animated.Value(0);
  private users = 0;
  private animation: Animated.CompositeAnimation | null = null;

  constructor(private readonly build: (value: Animated.Value) => Animated.CompositeAnimation) {}

  acquire(): void {
    this.users += 1;
    if (this.users !== 1) return;
    this.value.setValue(0);
    this.animation = this.build(this.value);
    this.animation.start();
  }

  release(): void {
    this.users = Math.max(0, this.users - 1);
    if (this.users !== 0) return;
    this.animation?.stop();
    this.animation = null;
    this.value.setValue(0);
  }
}

function useSharedLoop(loop: SharedLoop): void {
  useEffect(() => {
    loop.acquire();
    return () => loop.release();
  }, [loop]);
}

const spinLoop = new SharedLoop((value) =>
  Animated.loop(
    Animated.timing(value, {
      toValue: 1,
      duration: 1100,
      easing: Easing.linear,
      useNativeDriver: USE_NATIVE_DRIVER,
    }),
  ),
);
const spinRotate = spinLoop.value.interpolate({
  inputRange: [0, 1],
  outputRange: ["0deg", "360deg"],
});

const pulseLoop = new SharedLoop((value) =>
  Animated.loop(
    Animated.sequence([
      Animated.timing(value, {
        toValue: 1,
        duration: 1350,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.delay(450),
      Animated.timing(value, { toValue: 0, duration: 0, useNativeDriver: USE_NATIVE_DRIVER }),
    ]),
  ),
);
const pulseScale = pulseLoop.value.interpolate({ inputRange: [0, 1], outputRange: [1, 2.35] });
const pulseOpacity = pulseLoop.value.interpolate({
  inputRange: [0, 0.25, 1],
  outputRange: [0.55, 0.4, 0],
});

const breatheLoop = new SharedLoop((value) =>
  Animated.loop(
    Animated.sequence([
      Animated.timing(value, {
        toValue: 1,
        duration: 800,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(value, {
        toValue: 0,
        duration: 800,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]),
  ),
);
const breatheOpacity = breatheLoop.value.interpolate({
  inputRange: [0, 1],
  outputRange: [1, 0.45],
});

/** 铃铛：出现时轻摇两下后停在静态。所有铃铛共用一个值，同一时刻只跑一段摇摆。 */
const bellValue = new Animated.Value(0);
const bellRotate = bellValue.interpolate({
  inputRange: [-1, 0, 1],
  outputRange: ["-16deg", "0deg", "16deg"],
});
let bellSwinging = false;

function swingBell(): void {
  if (bellSwinging) return;
  bellSwinging = true;
  const step = (toValue: number, duration: number) =>
    Animated.timing(bellValue, {
      toValue,
      duration,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
  Animated.sequence([step(1, 110), step(-1, 160), step(0.7, 140), step(-0.5, 120), step(0, 110)]).start(
    () => {
      bellSwinging = false;
      bellValue.setValue(0);
    },
  );
}

function Spinner({ color }: { readonly color: string }) {
  useSharedLoop(spinLoop);
  return (
    <Animated.View style={{ transform: [{ rotate: spinRotate }] }}>
      <Icon name="Loader2" size={13} color={color} />
    </Animated.View>
  );
}

function Bell({ color }: { readonly color: string }) {
  useEffect(() => {
    swingBell();
  }, []);
  return (
    <Animated.View style={{ transform: [{ rotate: bellRotate }] }}>
      <Icon name="Bell" size={12} color={color} />
    </Animated.View>
  );
}

export function statusColor(status: ClassifiedStatus, isError: boolean, palette: SidebarPalette): string {
  if (status === "closed" || status === "idle") return palette.muted;
  if (isError) return palette.danger;
  if (status === "attention") return palette.warning;
  return palette.success;
}

/** 会话行左侧状态：运行中旋转 Loader2，需处理摇摆 Bell，其余为弱化圆点。 */
export const RowStatusIcon = memo(function RowStatusIcon({
  status,
  isError,
  palette,
}: {
  readonly status: ClassifiedStatus;
  readonly isError: boolean;
  readonly palette: SidebarPalette;
}) {
  const color = statusColor(status, isError, palette);
  if (status === "running") return <Spinner color={color} />;
  if (status === "attention") return <Bell color={color} />;
  return <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: color, opacity: 0.22 }} />;
});

export type DotMode = "static" | "pulse" | "breathe";

function PulseDot({ color, size }: { readonly color: string; readonly size: number }) {
  useSharedLoop(pulseLoop);
  const dot = { width: size, height: size, borderRadius: size / 2, backgroundColor: color };
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View
        pointerEvents="none"
        style={[dot, { position: "absolute", opacity: pulseOpacity, transform: [{ scale: pulseScale }] }]}
      />
      <View style={dot} />
    </View>
  );
}

function BreatheDot({ color, size }: { readonly color: string; readonly size: number }) {
  useSharedLoop(breatheLoop);
  return (
    <Animated.View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: breatheOpacity }}
    />
  );
}

/** 主机标签与活跃条上的小圆点：运行中扩散，需处理呼吸。 */
export function StatusDot({
  color,
  size = 6,
  opacity = 1,
  mode = "static",
}: {
  readonly color: string;
  readonly size?: number;
  readonly opacity?: number;
  readonly mode?: DotMode;
}) {
  if (mode === "pulse") return <PulseDot color={color} size={size} />;
  if (mode === "breathe") return <BreatheDot color={color} size={size} />;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity }} />;
}
