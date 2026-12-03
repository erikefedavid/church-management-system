import { redirect } from 'next/navigation';

export default function BirthdaysRedirectPage() {
  redirect('/followup?tab=birthdays');
}
