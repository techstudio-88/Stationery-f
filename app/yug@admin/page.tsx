import type { Metadata } from 'next';
import { I18nProvider } from '../../lib/i18n';
import Admin from '../../components/pages/Admin';

export const metadata: Metadata = {
  title: 'Admin · KalamKosh',
  description: 'KalamKosh platform admin panel',
};

export default function AdminRoute() {
  return (
    <I18nProvider>
      <Admin />
    </I18nProvider>
  );
}