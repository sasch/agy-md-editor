package tasks

// Priority constants ordered from highest to lowest urgency.
const (
	PriorityHighest = "highest"
	PriorityHigh    = "high"
	PriorityMedium  = "medium"
	PriorityLow     = "low"
	PriorityNone    = ""
)

// TaskPersonRef links a task to a resolved person profile in the workspace.
type TaskPersonRef struct {
	Path string `json:"path"`
	Name string `json:"name"`
}

// TaskItem represents a single Markdown checkbox item discovered in the workspace.
type TaskItem struct {
	ID          string          `json:"id"`
	NotePath    string          `json:"notePath"`
	NoteTitle   string          `json:"noteTitle"`
	Folder      string          `json:"folder"`
	LineNumber  int             `json:"lineNumber"`
	RawLine     string          `json:"rawLine"`
	Text        string          `json:"text"`
	Section     string          `json:"section"`
	Done        bool            `json:"done"`
	DueDate     string          `json:"dueDate"`
	Priority    string          `json:"priority"`
	Tags        []string        `json:"tags"`
	People      []TaskPersonRef `json:"people"`
	IndentLevel int             `json:"indentLevel"`
	ParentLine  int             `json:"parentLine"`
	ParentText  string          `json:"parentText"`
	NoteModTime string          `json:"noteModTime"`
}

// TasksIndex is the workspace-wide summary of all indexed Markdown tasks.
type TasksIndex struct {
	Tasks           []TaskItem `json:"tasks"`
	TotalCount      int        `json:"totalCount"`
	OpenCount       int        `json:"openCount"`
	DoneCount       int        `json:"doneCount"`
	OverdueCount    int        `json:"overdueCount"`
	DueTodayCount   int        `json:"dueTodayCount"`
	Folders         []string   `json:"folders"`
	Tags            []string   `json:"tags"`
	ExcludedFolders []string   `json:"excludedFolders"`
}
