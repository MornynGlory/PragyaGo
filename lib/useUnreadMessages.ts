import { supabase } from '@/lib/supabase';
import { useEffect, useState } from 'react';

export const useUnreadMessages = (rideId: string | null, userId: string | null): number => {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!rideId || !userId) { setUnreadCount(0); return; }

    const fetchUnread = async () => {
      try {
        const { count, error } = await supabase
          .from('ride_messages')
          .select('*', { count: 'exact', head: true })
          .eq('ride_id', rideId)
          .eq('is_read', false)
          .neq('sender_id', userId);
        if (error) {
          const msg = String((error as any)?.message ?? error ?? '');
          if (/fetch failed|network connection was lost|network request failed|timeout|offline/i.test(msg)) {
            console.warn('useUnreadMessages (network, will retry):', msg);
          } else {
            console.error('useUnreadMessages', error);
          }
          return;
        }
        setUnreadCount(count || 0);
      } catch (e) {
        const msg = String((e as any)?.message ?? e ?? '');
        if (/fetch failed|network connection was lost|network request failed|timeout|offline/i.test(msg)) {
          console.warn('useUnreadMessages (network, will retry):', msg);
        } else {
          console.error('useUnreadMessages', e);
        }
      }
    };

    fetchUnread();

    const channel = supabase
      .channel(`unread:${rideId}:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_messages', filter: `ride_id=eq.${rideId}` }, fetchUnread)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ride_messages', filter: `ride_id=eq.${rideId}` }, fetchUnread)
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [rideId, userId]);

  return unreadCount;
};
