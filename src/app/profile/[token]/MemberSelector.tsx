"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search, User, ChevronRight, Building2 } from "lucide-react";

interface Member {
  id: string;
  name: string;
  company: string;
  category: string;
}

export function MemberSelector({
  chapterName,
  token,
  members,
}: {
  chapterName: string;
  token: string;
  members: Member[];
}) {
  const [search, setSearch] = useState("");
  const router = useRouter();

  const filtered = search
    ? members.filter(
        (m) =>
          m.name.toLowerCase().includes(search.toLowerCase()) ||
          m.company.toLowerCase().includes(search.toLowerCase())
      )
    : members;

  return (
    <div className="flex flex-col min-h-screen">
      {/* Header */}
      <div className="bg-card border-b border-border shadow-sm">
        <div className="max-w-2xl mx-auto px-4 py-6 sm:px-6">
          <div className="flex items-center justify-between">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/chapter-logo.png"
              alt="Chapter Logo"
              className="h-14 sm:h-16 w-auto object-contain bg-white rounded-lg p-1"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
              }}
            />
            <div className="text-center">
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
                Member Profile
              </h1>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <a
              href="https://technodoc.in"
              target="_blank"
              rel="noopener noreferrer"
              title="Powered by TechnoDoc Solutions"
              className="transition-transform hover:scale-105"
            >
              <img
                src="/images/TechnoDoc-Logo.png"
                alt="TechnoDoc Solutions"
                className="h-9 sm:h-11 w-auto object-contain bg-white rounded p-1 border border-border/40 shadow-2xs"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            </a>
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 pt-6">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by name or company..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-3 rounded-xl bg-card border border-border text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary/50 transition-all shadow-sm"
          />
        </div>
        <p className="text-xs text-muted-foreground mt-2 ml-1">
          Select your name to fill in your profile details
        </p>
      </div>

      {/* Member List */}
      <div className="flex-1 max-w-2xl mx-auto w-full px-4 sm:px-6 py-4 space-y-2">
        {filtered.map((member) => (
          <button
            key={member.id}
            onClick={() => router.push(`/profile/${token}/${member.id}`)}
            className="group w-full flex items-center gap-3.5 p-4 rounded-xl bg-card border border-border hover:border-primary/30 hover:shadow-md transition-all duration-200 text-left active:scale-[0.99]"
          >
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 text-primary shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">
                {member.name}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <Building2 className="w-3 h-3 text-muted-foreground shrink-0" />
                <p className="text-xs text-muted-foreground truncate">{member.company}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
          </button>
        ))}

        {filtered.length === 0 && (
          <div className="py-16 text-center">
            <User className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">No members found</p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-6 flex flex-col items-center gap-2 border-t border-border">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
          Powered by Technodoc Solutions
        </p>
        <a href="https://technodoc.in" target="_blank" rel="noopener noreferrer">
          <img
            src="/images/TechnoDoc-Logo.png"
            alt="Technodoc Solutions"
            className="h-12 bg-white rounded-lg p-1 opacity-60 hover:opacity-100 transition-opacity"
          />
        </a>
      </div>
    </div>
  );
}
