import { useRouter } from 'expo-router';

type RouterLike = ReturnType<typeof useRouter>;

// Pop if there is a previous screen on the stack, otherwise land back on the
// correct home. Safer than router.back() for screens that can be opened
// directly from a push notification (where the stack has only one entry).
export function goBackOr(router: RouterLike, fallback: string) {
  try {
    if (router.canGoBack()) {
      router.back();
      return;
    }
  } catch {}
  router.replace(fallback as any);
}
