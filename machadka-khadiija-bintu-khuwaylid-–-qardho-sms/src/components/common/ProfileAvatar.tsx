/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Profile pictures: a photo the school uploaded, otherwise a modest Islamic
// avatar without a face: a woman in hijab, a man with a kufi cap and beard.
import React, { useState } from 'react';
import type { Gender, Student, Teacher, UserAccount } from '../../types';

export type AvatarGender = Gender | undefined;

/** Stock pictures of strangers (old placeholders) never count as a profile photo. */
export function isRealPhoto(url?: string | null): url is string {
  const u = (url || '').trim();
  if (!u) return false;
  return !/images\.unsplash\.com|randomuser\.me|pravatar\.cc/i.test(u);
}

/** Gender of a logged-in account: from its student or teacher record; staff default to male. */
export function genderForAccount(
  user: Pick<UserAccount, 'role' | 'linkedStudentId' | 'linkedTeacherId'> | null | undefined,
  students: Pick<Student, 'id' | 'gender'>[],
  teachers: Pick<Teacher, 'id' | 'gender'>[]
): AvatarGender {
  if (!user) return undefined;
  if (user.linkedStudentId) return students.find((s) => s.id === user.linkedStudentId)?.gender;
  if (user.linkedTeacherId) return teachers.find((t) => t.id === user.linkedTeacherId)?.gender;
  if (user.role === 'Parent' || user.role === 'Institute') return undefined;
  return 'Male';
}

const FemaleAvatar = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full block" aria-hidden="true">
    <rect width="64" height="64" fill="#E3F1EE" />
    {/* abaya / shoulders */}
    <path d="M6 64c2-15 12-22 26-22s24 7 26 22z" fill="#00463F" />
    {/* hijab around the head, falling over the shoulders */}
    <path d="M32 9c-11 0-18 9-18 20 0 9 3 15 8 19l-3 8h26l-3-8c5-4 8-10 8-19 0-11-7-20-18-20z" fill="#005A51" />
    <path d="M32 50c-6 0-11-2-14-6l1 7c4 3 8 4 13 4s9-1 13-4l1-7c-3 4-8 6-14 6z" fill="#004A43" />
    {/* face, no features */}
    <ellipse cx="32" cy="30" rx="9.5" ry="11.5" fill="#F1D3B4" />
    {/* gold trim of the hijab */}
    <ellipse cx="32" cy="30" rx="10.8" ry="12.8" fill="none" stroke="#FCA700" strokeWidth="1.3" />
  </svg>
);

const MaleAvatar = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full block" aria-hidden="true">
    <rect width="64" height="64" fill="#EAF0F5" />
    {/* white thobe */}
    <path d="M6 64c2-15 12-22 26-22s24 7 26 22z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
    <path d="M32 43v12" stroke="#CBD5E1" strokeWidth="1.2" />
    <rect x="28" y="38" width="8" height="6" rx="2" fill="#D9AD82" />
    {/* face, no features */}
    <ellipse cx="32" cy="29" rx="9.5" ry="11.5" fill="#E2B88E" />
    {/* beard */}
    <path d="M22.6 29c0 10 4.2 16 9.4 16s9.4-6 9.4-16c-2.4 4.6-5.6 6.4-9.4 6.4s-7-1.8-9.4-6.4z" fill="#3A2A1E" />
    {/* kufi cap */}
    <path d="M21.5 22c0-7.5 4.6-12 10.5-12s10.5 4.5 10.5 12z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
    <path d="M21.6 20.2h20.8" stroke="#005A51" strokeWidth="1.6" />
    <path d="M25 16.5h14M27 13.5h10" stroke="#9FC6BF" strokeWidth="0.9" strokeDasharray="1.2 1.4" />
  </svg>
);

const NeutralAvatar = () => (
  <svg viewBox="0 0 64 64" className="w-full h-full block" aria-hidden="true">
    <rect width="64" height="64" fill="#005A51" />
    {/* crescent and star */}
    <path d="M36 17a15 15 0 1 0 0 30 12 12 0 1 1 0-30z" fill="#FCA700" />
    <path d="M43 26l1.6 3.4 3.7.4-2.8 2.5.8 3.7-3.3-1.9-3.3 1.9.8-3.7-2.8-2.5 3.7-.4z" fill="#FCA700" />
  </svg>
);

interface ProfileAvatarProps {
  photoUrl?: string | null;
  gender?: AvatarGender;
  name?: string;
  /** Size, border and shape classes, e.g. "w-9 h-9 rounded-full border". */
  className?: string;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({ photoUrl, gender, name, className = 'w-9 h-9 rounded-full' }) => {
  const [failed, setFailed] = useState(false);
  if (isRealPhoto(photoUrl) && !failed) {
    return <img src={photoUrl} alt={name || ''} className={`${className} object-cover shrink-0`} onError={() => setFailed(true)} />;
  }
  return (
    <span role="img" aria-label={name || ''} className={`${className} inline-block overflow-hidden shrink-0`}>
      {gender === 'Female' ? <FemaleAvatar /> : gender === 'Male' ? <MaleAvatar /> : <NeutralAvatar />}
    </span>
  );
};
