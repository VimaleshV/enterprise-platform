'use client';

import { useEffect, useState } from 'react';
import { api, can, post } from '@/lib/api';
import { Resource, ActionButtons } from '@/components/Resource';
import { useUser } from '@/components/AuthContext';

type Job = { id: string; title: string; department: string; status: string };
type Candidate = { id: string; name: string; email: string; stage: string; job_id: string };

// Mirrors the backend state machine so we only show valid next steps.
const next: Record<string, string[]> = {
  applied: ['interview', 'rejected'],
  interview: ['offer', 'rejected'],
  offer: ['hired', 'rejected'],
  hired: [],
  rejected: [],
};

export default function RecruitmentPage() {
  const user = useUser();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    api<{ data: Job[] }>('/recruitment/jobs?limit=100').then((r) => setJobs(r.data));
  }, [tick]);

  return (
    <>
      <h1 style={{ marginTop: 0 }}>Recruitment</h1>
      <Resource<Job>
        title="Job openings"
        endpoint="/recruitment/jobs"
        writePermission="recruitment:write"
        onChange={() => setTick((t) => t + 1)}
        fields={[
          { name: 'title', label: 'Job title', required: true },
          { name: 'department', label: 'Department', required: true },
        ]}
        columns={[
          { key: 'title', label: 'Title' },
          { key: 'department', label: 'Department' },
          { key: 'status', label: 'Status', render: (j) => <span className="badge">{j.status}</span> },
        ]}
      />
      <Resource<Candidate>
        title="Candidates"
        endpoint="/recruitment/candidates"
        writePermission="recruitment:write"
        reloadKey={tick}
        fields={[
          { name: 'job_id', label: 'Job', type: 'select', required: true, options: jobs.map((j) => ({ value: j.id, label: j.title })) },
          { name: 'name', label: 'Name', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true },
        ]}
        columns={[
          { key: 'name', label: 'Name' },
          { key: 'email', label: 'Email' },
          { key: 'job', label: 'Job', render: (c) => jobs.find((j) => j.id === c.job_id)?.title ?? '' },
          { key: 'stage', label: 'Stage', render: (c) => <span className="badge">{c.stage}</span> },
          {
            key: 'actions', label: 'Move to',
            render: (c, reload) =>
              can(user, 'recruitment:write') ? (
                <ActionButtons onDone={reload}
                  actions={next[c.stage].map((s) => ({ label: s, run: () => post(`/recruitment/candidates/${c.id}/stage`, { stage: s }) }))} />
              ) : null,
          },
        ]}
      />
      <p className="muted">Moving a candidate to “hired” automatically adds them as an employee in ERP.</p>
    </>
  );
}
