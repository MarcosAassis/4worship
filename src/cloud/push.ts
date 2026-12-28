// Notificações neste aparelho.
import { apiUrl } from '../services/apiBase';
import { supabase } from './supabase';

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** null = o servidor não respondeu. publicKey vazia = desligado no servidor. */
export async function serverPushKey(): Promise<{ publicKey: string } | null> {
  try {
    const response = await fetch(apiUrl('/api/push/public-key'));
    if (!response.ok) return null;
    const data = await response.json();
    return { publicKey: data.enabled ? data.publicKey : '' };
  } catch {
    return null;
  }
}

async function subscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Ligado só se este aparelho está inscrito E gravado nesta conta. */
export async function pushEnabled(): Promise<boolean> {
  const current = await subscription();
  if (!current || Notification.permission !== 'granted') return false;
  const { data } = await supabase!.from('push_subscriptions').select('id').eq('endpoint', current.endpoint);
  return Boolean(data?.length);
}

const keyBytes = (base64: string) =>
  Uint8Array.from(atob(base64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Devolve a mensagem de erro, ou null quando ativou. Chamar a partir de um toque. */
export async function enablePush(publicKey: string): Promise<string | null> {
  try {
    if ((await Notification.requestPermission()) !== 'granted') {
      return 'O navegador não liberou as notificações. Libere nas permissões do site.';
    }
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return 'O app ainda está preparando as notificações. Recarregue a página.';
    await navigator.serviceWorker.ready;
    const created = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    });
    const { keys } = created.toJSON();
    const { error } = await supabase!.rpc('save_push_subscription', {
      p_endpoint: created.endpoint,
      p_p256dh: keys?.p256dh,
      p_auth: keys?.auth,
    });
    if (error) {
      await created.unsubscribe();
      return 'Este navegador não é aceito para notificações.';
    }
    return null;
  } catch {
    return 'Não foi possível ativar as notificações neste aparelho.';
  }
}

/** Sem usar o banco: serve quando a sessão já acabou. O servidor apaga o endereço morto no próximo aviso. */
export async function unsubscribeBrowser(): Promise<void> {
  if (pushSupported()) await (await subscription())?.unsubscribe();
}

export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;
  const current = await subscription();
  if (!current) return;
  await supabase!.from('push_subscriptions').delete().eq('endpoint', current.endpoint);
  await current.unsubscribe();
}
