import { NewsView } from '@/components/views/NewsView';

/**
 * News has its own tab rather than sitting behind a "See all" on the home screen.
 * It is the thing people open the app for several times a day, and a feature you have
 * to go looking for is a feature most people never find.
 */
export default function NewsScreen() {
  return <NewsView />;
}
