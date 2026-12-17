'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { UserRound } from '@/components/icons/StoreIconArt';
import CustomerDefaultAvatar from '@/components/account/CustomerDefaultAvatar';

type CustomerGender = 'female' | 'male' | null;

type HeaderCustomer = {
  name: string;
  avatar?: string | null;
  gender?: CustomerGender;
};

export default function UserMenuButton() {
  const [customer, setCustomer] = useState<HeaderCustomer | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    fetch('/api/account/me')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.success && data.customer) {
          setCustomer({
            name: data.customer.name,
            avatar: data.customer.avatar ?? null,
            gender: data.customer.gender ?? null,
          });
        }
      })
      .catch(() => {})
      .finally(() => setChecked(true));
  }, []);

  if (!checked) {
    return <span className="fbl-account-avatar-skeleton" aria-hidden="true" />;
  }

  if (customer) {
    const displayName = customer.name?.trim() || 'کاربر';

    return (
      <Link
        href="/account"
        className="fbl-account-avatar"
        aria-label={`حساب ${displayName}`}
        title={displayName}
      >
        {customer.avatar ? (
          <Image
            src={customer.avatar}
            alt=""
            fill
            sizes="44px"
            quality={92}
            draggable={false}
            className="fbl-account-avatar-image"
          />
        ) : (
          <CustomerDefaultAvatar
            gender={customer.gender ?? null}
            className="h-full w-full"
          />
        )}
      </Link>
    );
  }

  return (
    <Link
      href="/account"
      className="fl-icon-button"
      aria-label="حساب کاربری"
      title="حساب کاربری"
    >
      <UserRound size={19} strokeWidth={1.8} />
    </Link>
  );
}