import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { useEffect } from 'react';
import { queries } from './client';

const wait = (tries: number) => Math.min(30_000, 1000 * 2 ** tries);

/** One connection for the whole app. The server names the topics that changed, and every query whose key starts with one is asked again. */
export function useLive(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const hub = new HubConnectionBuilder()
      .withUrl('/live', { headers: { 'X-Movo': '1' } })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (c) => wait(c.previousRetryCount) })
      .configureLogging(LogLevel.None)
      .build();
    // The face of a person is also on what they asked for, and beside what they read
    const ask = (topic: string) => [topic, ...(topic === 'people' ? ['requests', 'subtitles'] : [])].forEach((t) => void queries.invalidateQueries({ queryKey: [t] }));
    hub.on('changed', (topics: string[]) => topics.forEach(ask));
    // What changed before this connection, and how many milliseconds ago. The page can only have missed what is younger than itself
    hub.on('lately', (topics: Record<string, number>) => Object.entries(topics).forEach(([topic, ago]) => { if (ago <= performance.now()) ask(topic); }));
    // Anything may have happened while nobody was listening
    hub.onreconnected(() => void queries.invalidateQueries());

    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const start = async (tries = 0) => {
      try {
        await hub.start();
        if (tries) void queries.invalidateQueries();
      } catch {
        if (!stopped) timer = setTimeout(() => void start(tries + 1), wait(tries));
      }
    };
    void start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      void hub.stop();
    };
  }, [on]);
}
