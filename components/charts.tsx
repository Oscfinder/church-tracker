"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, LabelList } from "recharts";

const S1 = "#2a78d6"; // categorical slot 1
const S2 = "#eb6834"; // categorical slot 2
const SURFACE = "#ffffff";
const INK2 = "#52514e";
const GRID = "#e7e5e0";
const tick = { fill: INK2, fontSize: 12 };
const tip = { contentStyle: { borderRadius: 8, border: `1px solid ${GRID}`, fontSize: 12 }, cursor: { fill: "rgba(0,0,0,0.04)" } };

export function AttendanceChart({ data }: { data: { label: string; returning: number; newcomers: number; total: number }[] }) {
  return (
    <div role="img" aria-label="Attendance per service, split into returning people and first-time visitors" style={{ height: 280 }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 280 }}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip {...tip} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: INK2 }} />
          <Bar dataKey="returning" name="Returning" stackId="a" fill={S1} stroke={SURFACE} strokeWidth={2} isAnimationActive={false} />
          <Bar dataKey="newcomers" name="First-time visitors" stackId="a" fill={S2} stroke={SURFACE} strokeWidth={2} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function FunnelChart({ data }: { data: { label: string; count: number }[] }) {
  return (
    <div role="img" aria-label="People by stage" style={{ height: 280 }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 360, height: 280 }}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 32, left: 0, bottom: 0 }} barCategoryGap="28%">
          <XAxis type="number" hide domain={[0, "dataMax"]} />
          <YAxis type="category" dataKey="label" tick={tick} tickLine={false} axisLine={false} width={100} />
          <Tooltip {...tip} />
          <Bar dataKey="count" name="People" fill={S1} radius={[0, 4, 4, 0]} isAnimationActive={false}>
            <LabelList dataKey="count" position="right" style={{ fill: INK2, fontSize: 12 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DeptChart({ data }: { data: { name: string; serving: number; interested: number }[] }) {
  return (
    <div role="img" aria-label="Department: people serving and people interested" style={{ height: 300 }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 300 }}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="24%">
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: GRID }} interval={0} />
          <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip {...tip} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: INK2 }} />
          <Bar dataKey="serving" name="Serving (workers & ministers)" fill={S1} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="interested" name="Interested (new people)" fill={S2} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NewPeopleChart({ data }: { data: { label: string; count: number }[] }) {
  return (
    <div role="img" aria-label="New first timers per week or month" style={{ height: 280 }}>
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 640, height: 280 }}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip {...tip} />
          <Bar dataKey="count" name="New first timers" fill={S2} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            <LabelList dataKey="count" position="top" style={{ fill: INK2, fontSize: 12 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
