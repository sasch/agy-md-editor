package people

// Person represents a single person profile discovered in the workspace's People folder
// along with aggregated mention and action-item counts across all workspace notes.
type Person struct {
	Path          string   `json:"path"`
	Name          string   `json:"name"`
	Role          string   `json:"role"`
	Org           string   `json:"org"`
	Email         string   `json:"email"`
	Aliases       []string `json:"aliases"`
	Tags          []string `json:"tags"`
	MentionCount  int      `json:"mentionCount"`
	NoteCount     int      `json:"noteCount"`
	OpenTaskCount int      `json:"openTaskCount"`
	DoneTaskCount int      `json:"doneTaskCount"`
	LastMentioned string   `json:"lastMentioned"`
}

// PersonMention represents a single line in a Markdown note that links to a person.
type PersonMention struct {
	NotePath    string `json:"notePath"`
	NoteTitle   string `json:"noteTitle"`
	LineNumber  int    `json:"lineNumber"`
	LineText    string `json:"lineText"`
	Section     string `json:"section"`
	IsTask      bool   `json:"isTask"`
	TaskDone    bool   `json:"taskDone"`
	NoteModTime string `json:"noteModTime"`
}

// CoMention represents another person who appears in the same notes as a given person.
type CoMention struct {
	PersonPath  string   `json:"personPath"`
	PersonName  string   `json:"personName"`
	Role        string   `json:"role"`
	Org         string   `json:"org"`
	SharedNotes []string `json:"sharedNotes"`
	Weight      int      `json:"weight"`
}

// PersonDetail contains full profile, backlinks, tasks, and co-mentions for one person.
type PersonDetail struct {
	Person     Person          `json:"person"`
	Mentions   []PersonMention `json:"mentions"`
	Tasks      []PersonMention `json:"tasks"`
	CoMentions []CoMention     `json:"coMentions"`
}

// GraphNode represents a person vertex in the relationship graph.
type GraphNode struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Role          string   `json:"role"`
	Org           string   `json:"org"`
	Tags          []string `json:"tags"`
	MentionCount  int      `json:"mentionCount"`
	OpenTaskCount int      `json:"openTaskCount"`
}

// GraphEdge represents a co-mention link between two people across one or more shared notes.
type GraphEdge struct {
	Source      string   `json:"source"`
	Target      string   `json:"target"`
	Weight      int      `json:"weight"`
	SharedNotes []string `json:"sharedNotes"`
}

// PeopleIndex is the workspace-wide directory and relationship graph summary.
type PeopleIndex struct {
	Folder         string      `json:"folder"`
	People         []Person    `json:"people"`
	Nodes          []GraphNode `json:"nodes"`
	Edges          []GraphEdge `json:"edges"`
	TotalMentions  int         `json:"totalMentions"`
	TotalOpenTasks int         `json:"totalOpenTasks"`
}

// PersonInput carries editable metadata for creating or updating a person profile.
type PersonInput struct {
	Name    string   `json:"name"`
	Role    string   `json:"role"`
	Org     string   `json:"org"`
	Email   string   `json:"email"`
	Aliases []string `json:"aliases"`
	Tags    []string `json:"tags"`
}
