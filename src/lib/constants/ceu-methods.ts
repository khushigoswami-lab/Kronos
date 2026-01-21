/**
 * CEU (Chapter Education Units) Earning Methods
 *
 * These are the standard BNI methods for earning continuing education credits.
 * Since the system only tracks total CEU count (not breakdown by method),
 * this list is used to guide users on how to earn more CEUs.
 */

export interface CEUMethod {
  id: string;
  name: string;
  points: number;
  description: string;
  effort: 'low' | 'medium' | 'high';
}

export const CEU_METHODS: CEUMethod[] = [
  {
    id: 'successnet',
    name: 'Read BNI SuccessNet',
    points: 1,
    description: 'Read articles on BNI SuccessNet',
    effort: 'low',
  },
  {
    id: 'podcasts',
    name: '5 Podcasts',
    points: 1,
    description: 'Listen to 5 BNI podcasts',
    effort: 'low',
  },
  {
    id: 'msp',
    name: 'MSP',
    points: 5,
    description: 'Complete Member Success Program',
    effort: 'high',
  },
  {
    id: 'leadership',
    name: 'Leadership Team',
    points: 4,
    description: 'Serve on chapter leadership team',
    effort: 'high',
  },
  {
    id: 'advance-msp',
    name: 'Advance MSP 1/2',
    points: 3,
    description: 'Complete advanced MSP training',
    effort: 'medium',
  },
  {
    id: 'advance-skills',
    name: 'Advance Skills',
    points: 3,
    description: 'Complete advanced skills training',
    effort: 'medium',
  },
  {
    id: 'events',
    name: 'Other BNI Events',
    points: 5,
    description: 'Attend regional or national events',
    effort: 'medium',
  },
  {
    id: 'books',
    name: 'BNI Books',
    points: 5,
    description: 'Read and report on Dr. Ivan Misner books',
    effort: 'medium',
  },
];

// Grouped by effort level for display
export const CEU_QUICK_WINS = CEU_METHODS.filter((m) => m.effort === 'low');
export const CEU_MEDIUM_EFFORT = CEU_METHODS.filter((m) => m.effort === 'medium');
export const CEU_HIGH_EFFORT = CEU_METHODS.filter((m) => m.effort === 'high');

// Sorted by points (highest first) for priority display
export const CEU_METHODS_BY_POINTS = [...CEU_METHODS].sort((a, b) => b.points - a.points);
