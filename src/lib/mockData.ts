import type { ProjectBucket, VersionStatus } from './domain';

export interface MockProject {
  id: string;
  title: string;
  clientName: string;
  latestVersionLabel: string;
  status: VersionStatus;
  bucket: ProjectBucket;
  openPins: number;
  conflicts: number;
  revisionsUsed: number;
  revisionLimit: number;
  updatedAt: string;
  finalApproverName: string;
  finalApproverEmail: string;
}

export const MOCK_PROJECTS: MockProject[] = [
  {
    id: 'prj-kestrel-01',
    title: 'Kestrel Coffee · Web Redesign',
    clientName: 'Kestrel Roasters',
    latestVersionLabel: 'V2',
    status: 'changes_requested',
    bucket: 'needs_you',
    openPins: 4,
    conflicts: 1,
    revisionsUsed: 1,
    revisionLimit: 2,
    updatedAt: '2026-12-23T11:40:00Z',
    finalApproverName: 'Ananya Rao',
    finalApproverEmail: 'ananya@kestrelcoffee.example',
  },
  {
    id: 'prj-marlow-02',
    title: 'Marlow Architecture · Portfolio',
    clientName: 'Marlow Studio',
    latestVersionLabel: 'V1',
    status: 'in_review',
    bucket: 'waiting_on_client',
    openPins: 0,
    conflicts: 0,
    revisionsUsed: 0,
    revisionLimit: 2,
    updatedAt: '2026-12-22T17:15:00Z',
    finalApproverName: 'David Marlow',
    finalApproverEmail: 'david@marlowarch.example',
  },
  {
    id: 'prj-verve-03',
    title: 'Verve Pay · Onboarding Flow',
    clientName: 'Verve Financial',
    latestVersionLabel: 'V3',
    status: 'approved_locked',
    bucket: 'approved',
    openPins: 0,
    conflicts: 0,
    revisionsUsed: 2,
    revisionLimit: 2,
    updatedAt: '2026-12-19T09:05:00Z',
    finalApproverName: 'Priya Nair',
    finalApproverEmail: 'priya@vervepay.example',
  },
];
