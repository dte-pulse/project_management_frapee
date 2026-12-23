frappe.pages["weekly-timesheet"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("Weekly Timesheet"),
		single_column: true,
	});

	frappe.weekly_timesheet_page = new WeeklyTimesheet(page);
	frappe.weekly_timesheet_page.init();
};

class WeeklyTimesheet {
	constructor(page) {
		this.page = page;
		this.state = {
			week_start: this.get_monday(frappe.datetime.get_today()),
			employee: null,
			employee_name: "",
			can_select_employee: false,
			dates: [],
			rows: [],
			activity_types: [],
			weekly_draft: null,
			timesheets: [],
			employees: [],
		};
		this.projects = [];
		this.row_seq = 0;
		this.saving_count = 0;
		this.load_seq = 0;
	}

	init() {
		this.$container = $('<div class="weekly-timesheet-page"></div>').appendTo(this.page.main);
		this.inject_styles();
		this.bind_events();
		this.load_projects();
		this.load_data();
	}

	api(method, args) {
		return Promise.resolve(
			frappe
				.call({
					method:
						"project_mgmt_ui.project_management.page.weekly_timesheet.weekly_timesheet." +
						method,
					args: args || {},
				})
				.then((r) => r.message)
		);
	}

	inject_styles() {
		if ($("#weekly-timesheet-style").length) return;
		$(
			`<style id="weekly-timesheet-style">
			.weekly-timesheet-page .ws-toolbar {
				display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
				justify-content: space-between; margin-bottom: 12px;
			}
			.weekly-timesheet-page .ws-toolbar-left,
			.weekly-timesheet-page .ws-toolbar-right {
				display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
			}
			.weekly-timesheet-page .ws-week-label { font-weight: 600; margin: 0 4px; }
			.weekly-timesheet-page .ws-summary { color: var(--text-muted); font-size: 12px; }
			.weekly-timesheet-page .ws-table-wrap {
				overflow-x: auto; border: 1px solid var(--border-color);
				border-radius: var(--border-radius-md); background: var(--card-bg);
			}
			.weekly-timesheet-page table.ws-grid {
				width: 100%; min-width: 1150px; margin: 0; border-collapse: collapse;
			}
			.weekly-timesheet-page table.ws-grid th {
				font-size: 11px; text-transform: uppercase; letter-spacing: 0.02em;
				color: var(--text-muted); background: var(--subtle-fg);
				border-bottom: 1px solid var(--border-color); padding: 8px 6px;
				white-space: nowrap;
			}
			.weekly-timesheet-page table.ws-grid td {
				padding: 5px 4px; vertical-align: middle; border-bottom: 1px solid var(--border-color);
			}
			.weekly-timesheet-page table.ws-grid tbody tr:last-child td { border-bottom: none; }
			.weekly-timesheet-page .ws-col-project { min-width: 150px; }
			.weekly-timesheet-page .ws-col-task { min-width: 150px; }
			.weekly-timesheet-page .ws-col-activity { min-width: 130px; }
			.weekly-timesheet-page .ws-col-desc { min-width: 170px; }
			.weekly-timesheet-page .ws-day-cell { width: 72px; }
			.weekly-timesheet-page .ws-hours { text-align: right; min-width: 62px; }
			.weekly-timesheet-page .ws-row-total { text-align: right; font-weight: 600; white-space: nowrap; }
			.weekly-timesheet-page .ws-row-submitted { background: var(--subtle-fg); }
			.weekly-timesheet-page .ws-row-submitted input { color: var(--text-muted); }
			.weekly-timesheet-page .ws-lock { font-size: 11px; color: var(--text-muted); white-space: nowrap; }
			.weekly-timesheet-page .ws-delete-row {
				padding: 1px 7px; line-height: 1.4; font-size: 15px;
			}
			.weekly-timesheet-page .ws-empty { padding: 24px; text-align: center; color: var(--text-muted); }
			.weekly-timesheet-page tfoot td {
				background: var(--subtle-fg); font-weight: 600; padding: 8px 6px;
				border-top: 1px solid var(--border-color);
			}
			.weekly-timesheet-page .ws-saving { color: var(--text-muted); font-size: 12px; }
			.weekly-timesheet-page .ws-draft-link { font-size: 12px; }
			.weekly-timesheet-page .ws-employee-select { width: auto; max-width: 240px; }
			</style>`
		).appendTo(document.head);
	}

	bind_events() {
		this.$container.on("click", ".ws-prev", () => this.change_week(-7));
		this.$container.on("click", ".ws-next", () => this.change_week(7));
		this.$container.on("click", ".ws-today", () => {
			this.state.week_start = this.get_monday(frappe.datetime.get_today());
			this.load_data();
		});
		this.$container.on("click", ".ws-add-row", () => this.add_row());
		this.$container.on("click", ".ws-delete-row", (e) => {
			this.delete_row($(e.currentTarget).data("row"));
		});
		this.$container.on("click", ".ws-open-draft", (e) => {
			e.preventDefault();
			frappe.set_route("Form", "Timesheet", $(e.currentTarget).data("name"));
		});
		this.$container.on("change", ".ws-employee-select", (e) => {
			const val = $(e.currentTarget).val();
			if (val && val !== this.state.employee) {
				this.state.employee = val;
				this.load_data();
			}
		});
		this.$container.on("change", ".ws-meta", (e) => this.on_meta_change($(e.currentTarget)));
		this.$container.on("change", ".ws-hours", (e) => this.on_hours_change($(e.currentTarget)));
		this.$container.on("keydown", ".ws-hours", (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				$(e.currentTarget).trigger("change");
			}
		});
	}

	get_monday(date_str) {
		const d = moment(date_str, "YYYY-MM-DD");
		const diff = (d.day() + 6) % 7;
		return d.subtract(diff, "days").format("YYYY-MM-DD");
	}

	escape_html(value) {
		return String(value == null ? "" : value)
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#39;");
	}

	fmt_num(value) {
		const n = Math.round(Number(value || 0) * 100) / 100;
		return String(n);
	}

	format_hours(value) {
		const n = Number(value || 0);
		if (!n) return "";
		return `${this.fmt_num(n)} h`;
	}

	day_label(date) {
		return moment(date, "YYYY-MM-DD").format("ddd DD MMM");
	}

	load_projects() {
		if (!frappe.model.can_read("Project")) {
			this.projects = [];
			return;
		}
		frappe.db
			.get_list("Project", {
				fields: ["name", "project_name"],
				filters: { status: "Open" },
				limit: 200,
				order_by: "modified desc",
			})
			.then((list) => {
				this.projects = list || [];
				this.update_project_datalist();
			})
			.catch(() => {
				this.projects = [];
			});
	}

	get_project_options() {
		const map = new Map();
		(this.projects || []).forEach((p) => {
			map.set(p.name, p.project_name || p.name);
		});
		(this.state.rows || []).forEach((r) => {
			if (r.project && !map.has(r.project)) map.set(r.project, r.project);
		});
		return Array.from(map.entries())
			.map(
				([name, label]) =>
					`<option value="${this.escape_html(name)}">${this.escape_html(label)}</option>`
			)
			.join("");
	}

	update_project_datalist() {
		this.$container.find("#ws-projects").html(this.get_project_options());
	}

	get_activity_type_options() {
		const set = new Set(this.state.activity_types || []);
		(this.state.rows || []).forEach((r) => {
			if (r.activity_type) set.add(r.activity_type);
		});
		return Array.from(set)
			.map((name) => `<option value="${this.escape_html(name)}"></option>`)
			.join("");
	}

	load_tasks_for_row(row) {
		if (!row || !row.project || !frappe.model.can_read("Task")) {
			if (row) {
				row._tasks = [];
				row._tasks_project = null;
				this.update_task_datalist(row);
			}
			return Promise.resolve();
		}
		const project = row.project;
		if (row._tasks_project === project && row._tasks) {
			this.update_task_datalist(row);
			return Promise.resolve();
		}
		row._tasks_project = project;
		return frappe.db
			.get_list("Task", {
				fields: ["name", "subject"],
				filters: {
					project: project,
					status: ["!=", "Cancelled"],
					is_group: 0,
				},
				limit: 100,
				order_by: "modified desc",
			})
			.then((list) => {
				if (row.project !== project) return;
				row._tasks = list || [];
				this.update_task_datalist(row);
			})
			.catch(() => {
				if (row.project === project) {
					row._tasks = [];
					this.update_task_datalist(row);
				}
			});
	}

	update_task_datalist(row) {
		const options = (row._tasks || [])
			.map(
				(t) =>
					`<option value="${this.escape_html(t.name)}">${this.escape_html(
						t.subject || t.name
					)}</option>`
			)
			.join("");
		this.$container.find(`#ws-tasks-${row._id}`).html(options);
	}

	load_data() {
		const seq = ++this.load_seq;
		frappe.dom.freeze(__("Loading..."));
		return this.api("get_weekly_data", {
			week_start: this.state.week_start,
			employee: this.state.employee || null,
		})
			.then((data) => {
				if (seq !== this.load_seq || !data) return;
				this.state.week_start = data.week_start;
				this.state.employee = data.employee;
				this.state.employee_name = data.employee_name;
				this.state.can_select_employee = data.can_select_employee;
				this.state.dates = data.dates || [];
				this.state.activity_types = data.activity_types || [];
				this.state.weekly_draft = data.weekly_draft;
				this.state.timesheets = data.timesheets || [];
				this.state.employees = data.employees || [];
				this.state.rows = (data.rows || []).map((row) => {
					const cells = {};
					Object.keys(row.cells || {}).forEach((date) => {
						const cell = row.cells[date];
						cells[date] = {
							hours: Number(cell.hours || 0),
							entries: cell.entries || [],
						};
					});
					return {
						...row,
						_id: "r" + ++this.row_seq,
						cells,
						_tasks: [],
						_tasks_project: null,
					};
				});
				this.render();
				this.state.rows.forEach((row) => {
					if (row.project) this.load_tasks_for_row(row);
				});
			})
			.catch((err) => {
				if (seq !== this.load_seq) return;
				const msg =
					(err && err.message) ||
					__("Could not load the weekly timesheet.");
				this.$container.html(
					`<div class="alert alert-warning">${this.escape_html(msg)}</div>`
				);
			})
			.finally(() => {
				frappe.dom.unfreeze();
			});
	}

	change_week(delta) {
		this.state.week_start = frappe.datetime.add_days(this.state.week_start, delta);
		this.load_data();
	}

	get_row(row_id) {
		return this.state.rows.find((r) => r._id === row_id);
	}

	row_entries(row) {
		const entries = [];
		Object.values(row.cells || {}).forEach((cell) => {
			(cell.entries || []).forEach((entry) => entries.push(entry));
		});
		return entries;
	}

	row_total(row) {
		return Object.values(row.cells || {}).reduce(
			(sum, cell) => sum + Number(cell.hours || 0),
			0
		);
	}

	has_any_entries() {
		return this.state.rows.some((row) => this.row_entries(row).length);
	}

	day_total(date) {
		return this.state.rows.reduce((sum, row) => {
			const cell = row.cells && row.cells[date];
			return sum + Number((cell && cell.hours) || 0);
		}, 0);
	}

	week_total() {
		return this.state.rows.reduce((sum, row) => sum + this.row_total(row), 0);
	}

	render() {
		const dates = this.state.dates || [];
		const rows_html = this.state.rows.length
			? this.state.rows.map((row) => this.row_html(row, dates)).join("")
			: `<tr><td colspan="${dates.length + 7}" class="ws-empty">${__(
					"No hours logged for this week. Click Add Row to start."
			  )}</td></tr>`;

		const day_headers = dates
			.map(
				(date) =>
					`<th class="text-center ws-day-head">${this.escape_html(
						this.day_label(date)
					)}</th>`
			)
			.join("");

		const day_totals = dates
			.map(
				(date) =>
					`<td class="text-center" data-day-total="${date}">${this.escape_html(
						this.format_hours(this.day_total(date)) || "0 h"
					)}</td>`
			)
			.join("");

		const week_end = dates.length ? dates[dates.length - 1] : this.state.week_start;
		const week_label = `${moment(this.state.week_start, "YYYY-MM-DD").format(
			"DD MMM YYYY"
		)} – ${moment(week_end, "YYYY-MM-DD").format("DD MMM YYYY")}`;
		const employee_label = this.state.employee_name
			? `${this.escape_html(this.state.employee_name)} (${this.escape_html(
					this.state.employee || ""
			  )})`
			: "";
		const draft_link = this.state.weekly_draft
			? `<a href="#" class="ws-draft-link ws-open-draft" data-name="${this.escape_html(
					this.state.weekly_draft
			  )}">${__("Open Timesheet")}: ${this.escape_html(this.state.weekly_draft)}</a>`
			: "";
		const employee_select =
			this.state.can_select_employee && (this.state.employees || []).length
				? `<select class="form-control input-sm ws-employee-select">${(
						this.state.employees || []
				  )
						.map(
							(e) =>
								`<option value="${this.escape_html(e.name)}" ${
									e.name === this.state.employee ? "selected" : ""
								}>${this.escape_html(e.employee_name || e.name)} (${this.escape_html(
									e.name
								)})</option>`
						)
						.join("")}</select>`
				: "";

		this.$container.html(`
			<datalist id="ws-projects">${this.get_project_options()}</datalist>
			<datalist id="ws-activity-types">${this.get_activity_type_options()}</datalist>
			<div class="ws-toolbar">
				<div class="ws-toolbar-left">
					<button class="btn btn-default btn-sm ws-prev" title="${__("Previous week")}">&lsaquo;</button>
					<button class="btn btn-default btn-sm ws-today">${__("This Week")}</button>
					<button class="btn btn-default btn-sm ws-next" title="${__("Next week")}">&rsaquo;</button>
					<span class="ws-week-label">${this.escape_html(week_label)}</span>
					<span class="ws-saving"></span>
				</div>
				<div class="ws-toolbar-right">
					${employee_select}
					<span class="ws-summary">
						${!employee_select && employee_label ? `${employee_label} &middot; ` : ""}
						${__("Total")}: <strong data-week-total>${this.escape_html(
							this.format_hours(this.week_total()) || "0 h"
						)}</strong>
						${draft_link ? ` &middot; ${draft_link}` : ""}
					</span>
					<button class="btn btn-primary btn-sm ws-add-row">+ ${__("Add Row")}</button>
				</div>
			</div>
			<div class="ws-table-wrap">
				<table class="table ws-grid">
					<thead>
						<tr>
							<th>${__("Project")}</th>
							<th>${__("Task")}</th>
							<th>${__("Activity Type")}</th>
							<th>${__("Description / Tags")}</th>
							<th class="text-center">${__("Billable")}</th>
							${day_headers}
							<th class="text-right">${__("Total")}</th>
							<th></th>
						</tr>
					</thead>
					<tbody>${rows_html}</tbody>
					<tfoot>
						<tr>
							<td colspan="5" class="text-right">${__("Daily total")}</td>
							${day_totals}
							<td class="text-right" data-week-total>${this.escape_html(
								this.format_hours(this.week_total()) || "0 h"
							)}</td>
							<td></td>
						</tr>
					</tfoot>
				</table>
			</div>
		`);
	}

	row_html(row, dates) {
		const read_only = Number(row.docstatus) === 1;
		const disabled = read_only ? "disabled" : "";
		const task_options = (row._tasks || [])
			.map(
				(t) =>
					`<option value="${this.escape_html(t.name)}">${this.escape_html(
						t.subject || t.name
					)}</option>`
			)
			.join("");

		const day_cells = dates
			.map((date) => {
				const cell = row.cells && row.cells[date];
				const hours = cell ? Number(cell.hours || 0) : 0;
				return `<td class="ws-day-cell">
					<input type="number" step="0.25" min="0" max="24"
						class="form-control input-sm ws-hours"
						data-row="${row._id}" data-date="${date}"
						value="${hours ? this.fmt_num(hours) : ""}" ${disabled}>
				</td>`;
			})
			.join("");

		return `<tr class="ws-row ${read_only ? "ws-row-submitted" : ""}" data-row="${row._id}">
			<td class="ws-col-project">
				<input class="form-control input-sm ws-meta" data-row="${row._id}"
					data-field="project" list="ws-projects" autocomplete="off"
					placeholder="${__("Project")}" value="${this.escape_html(
			row.project || ""
		)}" ${disabled}>
			</td>
			<td class="ws-col-task">
				<input class="form-control input-sm ws-meta" data-row="${row._id}"
					data-field="task" list="ws-tasks-${row._id}" autocomplete="off"
					placeholder="${__("Task")}" value="${this.escape_html(
			row.task || ""
		)}" ${disabled}>
				<datalist id="ws-tasks-${row._id}">${task_options}</datalist>
			</td>
			<td class="ws-col-activity">
				<input class="form-control input-sm ws-meta" data-row="${row._id}"
					data-field="activity_type" list="ws-activity-types" autocomplete="off"
					placeholder="${__("Activity Type")}" value="${this.escape_html(
			row.activity_type || ""
		)}" ${disabled}>
			</td>
			<td class="ws-col-desc">
				<input class="form-control input-sm ws-meta" data-row="${row._id}"
					data-field="description" autocomplete="off"
					placeholder="${__("Description / Tags")}" value="${this.escape_html(
			row.description || ""
		)}" ${disabled}>
			</td>
			<td class="text-center">
				<input type="checkbox" class="ws-meta" data-row="${row._id}"
					data-field="is_billable" ${row.is_billable ? "checked" : ""} ${disabled}>
			</td>
			${day_cells}
			<td class="ws-row-total" data-row-total="${row._id}">${this.escape_html(
			this.format_hours(this.row_total(row))
		)}</td>
			<td class="ws-row-action">
				${
					read_only
						? `<span class="ws-lock">${__("Submitted")}</span>`
						: `<button class="btn btn-xs btn-default ws-delete-row" data-row="${row._id}" title="${__(
								"Delete row"
						  )}">&times;</button>`
				}
			</td>
		</tr>`;
	}

	recalc_totals() {
		this.state.rows.forEach((row) => {
			row.total_hours = this.row_total(row);
			this.$container
				.find(`[data-row-total="${row._id}"]`)
				.text(this.format_hours(row.total_hours));
		});
		(this.state.dates || []).forEach((date) => {
			this.$container
				.find(`[data-day-total="${date}"]`)
				.text(this.format_hours(this.day_total(date)) || "0 h");
		});
		this.$container
			.find("[data-week-total]")
			.text(this.format_hours(this.week_total()) || "0 h");
	}

	set_saving(delta) {
		this.saving_count = Math.max(0, this.saving_count + delta);
		this.$container
			.find(".ws-saving")
			.text(this.saving_count ? __("Saving...") : "");
	}

	add_row() {
		const row = {
			_id: "r" + ++this.row_seq,
			key: "",
			project: "",
			task: "",
			activity_type: "",
			description: "",
			is_billable: 0,
			docstatus: 0,
			cells: {},
			total_hours: 0,
			_tasks: [],
			_tasks_project: null,
		};
		this.state.rows.push(row);
		this.render();
		this.$container
			.find(`.ws-row[data-row="${row._id}"] input[data-field="project"]`)
			.trigger("focus");
	}

	on_meta_change($el) {
		const row = this.get_row($el.data("row"));
		if (!row || Number(row.docstatus) === 1) return;
		const field = $el.data("field");
		const value =
			field === "is_billable" ? ($el.is(":checked") ? 1 : 0) : ($el.val() || "").trim();

		const old_project = row.project;
		row[field] = value;

		if (field === "project" && value !== old_project) {
			row.task = "";
			row._tasks = [];
			row._tasks_project = null;
			this.$container
				.find(`.ws-row[data-row="${row._id}"] input[data-field="task"]`)
				.val("");
			this.load_tasks_for_row(row);
		}

		if (field === "task" && value && !row.project) {
			frappe.db
				.get_value("Task", value, "project")
				.then((r) => {
					const project = r.message && r.message.project;
					if (project) {
						row.project = project;
						this.$container
							.find(`.ws-row[data-row="${row._id}"] input[data-field="project"]`)
							.val(project);
						this.load_tasks_for_row(row);
					}
					this.save_row_meta(row);
				})
				.catch(() => this.save_row_meta(row));
			return;
		}

		this.save_row_meta(row);
	}

	save_row_meta(row) {
		const entries = this.row_entries(row);
		if (!entries.length) return Promise.resolve();
		if (entries.some((e) => Number(e.docstatus) === 1)) return Promise.resolve();

		this.set_saving(1);
		return this.api("update_row_meta", {
			week_start: this.state.week_start,
			employee: this.state.employee,
			entries: JSON.stringify(entries),
			project: row.project || null,
			task: row.task || null,
			activity_type: row.activity_type || null,
			description: row.description || null,
			is_billable: row.is_billable ? 1 : 0,
		})
			.catch(() => {
				frappe.show_alert({
					message: __("Could not save the row details. Reloading."),
					indicator: "red",
				});
				this.load_data();
			})
			.finally(() => this.set_saving(-1));
	}

	on_hours_change($el) {
		const row = this.get_row($el.data("row"));
		const date = $el.data("date");
		if (!row || Number(row.docstatus) === 1) return;

		let value = parseFloat($el.val());
		if (isNaN(value) || value < 0) value = 0;
		if (value > 24) {
			frappe.show_alert({
				message: __("Hours must be between 0 and 24."),
				indicator: "orange",
			});
			value = 24;
			$el.val(24);
		}
		value = Math.round(value * 100) / 100;

		const existing = row.cells[date] || { hours: 0, entries: [] };
		const entries = existing.entries || [];

		if (value === 0 && !entries.length) {
			delete row.cells[date];
			$el.val("");
			this.recalc_totals();
			return;
		}

		row.cells[date] = { hours: value, entries };
		this.recalc_totals();
		this.save_cell(row, date, value, entries);
	}

	save_cell(row, date, hours, entries) {
		this.set_saving(1);
		return this.api("save_cell", {
			week_start: this.state.week_start,
			employee: this.state.employee,
			date: date,
			hours: hours,
			project: row.project || null,
			task: row.task || null,
			activity_type: row.activity_type || null,
			description: row.description || null,
			is_billable: row.is_billable ? 1 : 0,
			entries: JSON.stringify(entries || []),
		})
			.then((result) => {
				if (!result) return;
				if (!result.entries || !result.entries.length) {
					delete row.cells[date];
				} else {
					row.cells[date] = {
						hours: Number(result.hours || 0),
						entries: result.entries,
					};
				}
				if (result.row) {
					row.project = result.row.project || "";
					row.task = result.row.task || "";
					row.activity_type = result.row.activity_type || "";
					row.description = result.row.description || "";
					row.is_billable = Number(result.row.is_billable || 0);
					const $row = this.$container.find(`.ws-row[data-row="${row._id}"]`);
					$row
						.find('input[data-field="project"]')
						.val(row.project);
					$row.find('input[data-field="task"]').val(row.task);
					$row
						.find('input[data-field="activity_type"]')
						.val(row.activity_type);
					$row
						.find('input[data-field="description"]')
						.val(row.description);
					$row
						.find('input[data-field="is_billable"]')
						.prop("checked", !!row.is_billable);
					if (row.project) this.load_tasks_for_row(row);
				}
				if (result.entries && result.entries.length) {
					this.state.weekly_draft = result.entries[0].parent;
				} else if (!this.has_any_entries()) {
					this.state.weekly_draft = null;
				}
				this.recalc_totals();
			})
			.catch(() => {
				frappe.show_alert({
					message: __("Could not save the hours. Reloading."),
					indicator: "red",
				});
				this.load_data();
			})
			.finally(() => this.set_saving(-1));
	}

	delete_row(row_id) {
		const row = this.get_row(row_id);
		if (!row || Number(row.docstatus) === 1) return;
		const entries = this.row_entries(row);
		const remove = () => {
			this.state.rows = this.state.rows.filter((r) => r._id !== row_id);
			if (!this.has_any_entries()) this.state.weekly_draft = null;
			this.render();
		};
		if (!entries.length) {
			remove();
			return;
		}
		frappe.confirm(__("Delete this row and all its hours?"), () => {
			this.set_saving(1);
			this.api("delete_row", {
				week_start: this.state.week_start,
				employee: this.state.employee,
				entries: JSON.stringify(entries),
			})
				.then(remove)
				.catch(() => {
					frappe.show_alert({
						message: __("Could not delete the row. Reloading."),
						indicator: "red",
					});
					this.load_data();
				})
				.finally(() => this.set_saving(-1));
		});
	}
}
