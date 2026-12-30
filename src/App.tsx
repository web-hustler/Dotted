import DottedPrototype from '@/components/DottedPrototype';
import { GuestReviewPage } from '@/pages/GuestReviewPage';
import { NotFoundPage } from '@/pages/NotFoundPage';

export function App() {
  const path = typeof window !== 'undefined' ? window.location.pathname : '/';

  // Client magic-link review page: /r/:token
  const guestMatch = path.match(/^\/r\/([^/]+)\/?$/);
  if (guestMatch && guestMatch[1]) {
    return <GuestReviewPage token={decodeURIComponent(guestMatch[1])} />;
  }

  // Known main app routes
  if (path === '/' || path === '/index.html') {
    return <DottedPrototype />;
  }

  // Friendly 404 page for unknown routes
  return <NotFoundPage />;
}
