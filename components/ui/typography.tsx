import React from 'react'
import { StyleSheet, Text, TextInput, TextInputProps, TextProps } from 'react-native'

// Shared typography primitives for layout-critical text. These use the
// bundled Inter font and a tighter font-size cap (1.15) so prices, plates,
// OTP codes, primary buttons, route rows, turn cards and badges stay
// predictable at every system text-scale setting. General body text keeps
// the phone's system font + the looser 1.15..1.3 cap set in app/_layout.tsx.

export const FONT = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extrabold: 'Inter_800ExtraBold',
} as const

const LAYOUT_MAX_SCALE = 1.15

export function AppText({ style, ...rest }: TextProps) {
  return (
    <Text
      maxFontSizeMultiplier={LAYOUT_MAX_SCALE}
      {...rest}
      style={[{ fontFamily: FONT.regular }, style]}
    />
  )
}

export function AppTextInput({ style, ...rest }: TextInputProps) {
  return (
    <TextInput
      maxFontSizeMultiplier={LAYOUT_MAX_SCALE}
      {...rest}
      style={[{ fontFamily: FONT.regular }, style]}
    />
  )
}

// GH₵ amounts. Pass the numeric value OR a pre-formatted string in `value`.
export function MoneyText({
  value,
  decimals = 2,
  showCurrency = true,
  style,
  ...rest
}: Omit<TextProps, 'children'> & {
  value: number | string | null | undefined
  decimals?: number
  showCurrency?: boolean
}) {
  const formatted =
    typeof value === 'number'
      ? value.toFixed(decimals)
      : typeof value === 'string' && value.length > 0
        ? value
        : '0.00'
  return (
    <AppText
      {...rest}
      style={[styles.money, style]}
    >
      {showCurrency ? `GH₵ ${formatted}` : formatted}
    </AppText>
  )
}

export function PlateText({ children, style, ...rest }: TextProps) {
  return (
    <AppText
      {...rest}
      style={[styles.plate, style]}
    >
      {children}
    </AppText>
  )
}

export function CodeText({ children, style, ...rest }: TextProps) {
  return (
    <AppText
      {...rest}
      style={[styles.code, style]}
    >
      {children}
    </AppText>
  )
}

// Styled TextInput for OTP code entry — tabular digits, Inter semibold.
export function CodeTextInput({ style, ...rest }: TextInputProps) {
  return (
    <AppTextInput
      {...rest}
      style={[styles.code, style]}
    />
  )
}

export function ButtonText({ children, style, ...rest }: TextProps) {
  return (
    <AppText
      {...rest}
      style={[styles.button, style]}
    >
      {children}
    </AppText>
  )
}

// Rating / ETA / status pills — small layout-critical badges.
export function BadgeText({ children, style, ...rest }: TextProps) {
  return (
    <AppText
      {...rest}
      style={[styles.badge, style]}
    >
      {children}
    </AppText>
  )
}

// Route row inputs (pickup / stops / destination) — Inter so they don't
// reflow between inputs and the connecting-dot column.
export function RouteInput({ style, ...rest }: TextInputProps) {
  return (
    <AppTextInput
      {...rest}
      style={[styles.routeInput, style]}
    />
  )
}

export function RouteText({ children, style, ...rest }: TextProps) {
  return (
    <AppText
      {...rest}
      style={[styles.routeText, style]}
    >
      {children}
    </AppText>
  )
}

// Driver TurnCard primary/secondary text.
export function TurnCardText({ children, style, ...rest }: TextProps) {
  return (
    <AppText
      {...rest}
      style={[styles.turnCard, style]}
    >
      {children}
    </AppText>
  )
}

const styles = StyleSheet.create({
  money: {
    fontFamily: FONT.bold,
    fontVariant: ['tabular-nums'],
  },
  plate: {
    fontFamily: FONT.bold,
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
  },
  code: {
    fontFamily: FONT.semibold,
    letterSpacing: 2,
    fontVariant: ['tabular-nums'],
  },
  button: {
    fontFamily: FONT.bold,
    fontSize: 16,
  },
  badge: {
    fontFamily: FONT.semibold,
    fontSize: 12,
  },
  routeInput: {
    fontFamily: FONT.medium,
    fontSize: 15,
  },
  routeText: {
    fontFamily: FONT.medium,
    fontSize: 15,
  },
  turnCard: {
    fontFamily: FONT.semibold,
  },
})
