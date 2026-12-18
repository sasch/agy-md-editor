export interface Person {
  path: string;
  name: string;
  role: string;
  org: string;
  email: string;
  aliases: string[];
  tags: string[];
  mentionCount: number;
  noteCount: number;
  openTaskCount: number;
  doneTaskCount: number;
  lastMentioned: string;
}

export interface PersonMention {
  notePath: string;
  noteTitle: string;
  lineNumber: number;
  lineText: string;
  section: string;
  isTask: boolean;
  taskDone: boolean;
  noteModTime: string;
}

export interface CoMention {
  personPath: string;
  personName: string;
  role: string;
  org: string;
  sharedNotes: string[];
  weight: number;
}

export interface PersonDetail {
  person: Person;
  mentions: PersonMention[];
  tasks: PersonMention[];
  coMentions: CoMention[];
}

export interface GraphNode {
  id: string;
  name: string;
  role: string;
  org: string;
  tags: string[];
  mentionCount: number;
  openTaskCount: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  weight: number;
  sharedNotes: string[];
}

export interface PeopleIndex {
  folder: string;
  people: Person[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  totalMentions: number;
  totalOpenTasks: number;
}

export interface PersonInput {
  name: string;
  role: string;
  org: string;
  email: string;
  aliases: string[];
  tags: string[];
}

export type PersonClickBehavior = 'sidebar' | 'note';
