"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";

interface MemberScore {
  rank: number;
  memberId: string;
  name: string;
  totalScore: number;
  colorStatus: string;
}

const STATUS_COLORS: Record<string, string> = {
  GREEN: "bg-green-500",
  AMBER: "bg-amber-500",
  RED: "bg-red-500",
  GREY: "bg-gray-400",
};

function formatMonth(month: string): string {
  const [year, m] = month.split("-");
  const date = new Date(Number(year), Number(m) - 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export function PublicScoreBoard({
  chapterName,
  month,
  members,
  token,
}: {
  chapterName: string;
  month: string;
  members: MemberScore[];
  token: string;
}) {
  const [search, setSearch] = useState("");

  const filtered = search
    ? members.filter((m) =>
        m.name.toLowerCase().includes(search.toLowerCase())
      )
    : members;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-2xl">{chapterName}</CardTitle>
        <p className="text-muted-foreground">{formatMonth(month)}</p>
        <div className="relative mt-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search member..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="py-3 pr-4 font-medium text-muted-foreground w-12">Rank</th>
                <th className="py-3 pr-4 font-medium text-muted-foreground">Member</th>
                <th className="py-3 pr-4 font-medium text-muted-foreground text-right w-20">Score</th>
                <th className="py-3 font-medium text-muted-foreground text-center w-16">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((member) => (
                <tr key={member.memberId} className="border-b last:border-0 hover:bg-muted/50 transition-colors">
                  <td className="py-3 pr-4 text-muted-foreground">{member.rank}</td>
                  <td className="py-3 pr-4">
                    <Link
                      href={`/public/${token}/${member.memberId}`}
                      className="text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 hover:underline"
                    >
                      {member.name}
                    </Link>
                  </td>
                  <td className="py-3 pr-4 text-right font-medium">{member.totalScore}</td>
                  <td className="py-3 flex justify-center">
                    <span
                      className={`inline-block w-3 h-3 rounded-full ${STATUS_COLORS[member.colorStatus] ?? "bg-gray-400"}`}
                      title={member.colorStatus}
                    />
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-muted-foreground">
                    No members found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
