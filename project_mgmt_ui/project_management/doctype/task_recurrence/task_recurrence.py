# Copyright (c) 2026, Freebuff and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import getdate

from project_mgmt_ui.recurrence.utils import (
	WEEKDAYS,
	get_next_occurrence,
	repeat_option_from_recurrence,
)


class TaskRecurrence(Document):
	def validate(self):
		self.validate_schedule()
		self.set_next_occurrence()

	def validate_schedule(self):
		if not self.task:
			frappe.throw(_("Task is required."))

		if not self.repeat_every or self.repeat_every < 1:
			frappe.throw(_("Repeat Every must be at least 1."))

		if not self.start_date:
			frappe.throw(_("Start Date is required."))

		if self.end_date and getdate(self.end_date) < getdate(self.start_date):
			frappe.throw(_("End Date cannot be before Start Date."))

		if self.frequency == "Weekly":
			seen = set()
			rows = []
			for row in self.repeat_on or []:
				if row.day in WEEKDAYS and row.day not in seen:
					seen.add(row.day)
					rows.append(row)
			self.repeat_on = rows

			if not self.repeat_on:
				start_weekday = WEEKDAYS[getdate(self.start_date).weekday()]
				self.append("repeat_on", {"day": start_weekday})

	def set_next_occurrence(self):
		if self.status == "Stopped":
			self.next_occurrence = None
			return

		schedule_changed = (
			self.is_new()
			or not self.next_occurrence
			or self.has_value_changed("start_date")
			or self.has_value_changed("frequency")
			or self.has_value_changed("repeat_every")
			or self.has_value_changed("repeat_on")
		)
		if not schedule_changed:
			return

		next_occurrence = get_next_occurrence(self, self.start_date)
		if next_occurrence and self.end_date and getdate(next_occurrence) > getdate(self.end_date):
			next_occurrence = None
			self.status = "Stopped"
		self.next_occurrence = next_occurrence

	def on_update(self):
		if not self.task:
			return

		is_recurring = 1 if self.status in ("Active", "Paused") else 0
		repeat_option = repeat_option_from_recurrence(self)
		if frappe.db.exists("Task", self.task):
			frappe.db.set_value(
				"Task",
				self.task,
				{
					"is_recurring": is_recurring,
					"recurrence": self.name,
					"repeat": repeat_option,
				},
				update_modified=False,
			)
