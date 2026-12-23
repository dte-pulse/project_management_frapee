from frappe.utils import add_days, add_months, add_years, cint, get_datetime, getdate

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
WEEKDAY_INDEX = {day: index for index, day in enumerate(WEEKDAYS)}
REPEAT_OPTIONS = [
	"Does not repeat",
	"Daily",
	"Weekdays",
	"Weekly",
	"Monthly",
	"Yearly",
	"Customised",
]


def schedule_from_repeat_option(repeat_option, start_date):
	"""Return frequency, repeat_every, and repeat days for a Repeat option."""
	if repeat_option == "Daily":
		return {"frequency": "Daily", "repeat_every": 1, "days": []}
	if repeat_option == "Weekdays":
		return {"frequency": "Weekly", "repeat_every": 1, "days": WEEKDAYS[:5]}
	if repeat_option == "Weekly":
		weekday = WEEKDAYS[getdate(start_date).weekday()]
		return {"frequency": "Weekly", "repeat_every": 1, "days": [weekday]}
	if repeat_option == "Monthly":
		return {"frequency": "Monthly", "repeat_every": 1, "days": []}
	if repeat_option == "Yearly":
		return {"frequency": "Yearly", "repeat_every": 1, "days": []}
	return None


def repeat_option_from_recurrence(recurrence):
	"""Return the Task Repeat dropdown value for a Task Recurrence."""
	if not recurrence or recurrence.status == "Stopped":
		return "Does not repeat"

	if cint(recurrence.repeat_every or 1) != 1:
		return "Customised"

	if recurrence.frequency == "Daily":
		return "Daily"
	if recurrence.frequency == "Monthly":
		return "Monthly"
	if recurrence.frequency == "Yearly":
		return "Yearly"
	if recurrence.frequency == "Weekly":
		days = {row.day for row in (recurrence.repeat_on or []) if getattr(row, "day", None) in WEEKDAY_INDEX}
		if days == set(WEEKDAYS[:5]):
			return "Weekdays"
		if len(days) == 1:
			return "Weekly"
		return "Customised"
	return "Customised"


def get_next_occurrence(recurrence, after_date):
	"""Return the next recurrence date after `after_date`."""
	after_date = getdate(after_date)
	frequency = recurrence.frequency
	repeat_every = max(1, cint(recurrence.repeat_every or 1))

	if frequency == "Daily":
		return add_days(after_date, repeat_every)

	if frequency == "Weekly":
		days = sorted(
			{
				WEEKDAY_INDEX[row.day]
				for row in (recurrence.repeat_on or [])
				if getattr(row, "day", None) in WEEKDAY_INDEX
			}
		)
		if not days:
			days = [after_date.weekday()]

		current_weekday = after_date.weekday()
		for weekday in days:
			if weekday > current_weekday:
				return add_days(after_date, weekday - current_weekday)

		week_start = add_days(after_date, -current_weekday)
		next_week_start = add_days(week_start, 7 * repeat_every)
		return add_days(next_week_start, days[0])

	if frequency == "Monthly":
		return add_months(after_date, repeat_every)

	if frequency == "Yearly":
		return add_years(after_date, repeat_every)

	return None


def get_occurrence_datetimes(original_task, occurrence_date):
	"""Build start and end datetimes for a new task on `occurrence_date`."""
	occurrence_date = getdate(occurrence_date)
	original_start = get_datetime(original_task.exp_start_date) if original_task.exp_start_date else None
	original_end = get_datetime(original_task.exp_end_date) if original_task.exp_end_date else None

	if original_start:
		start_time = original_start.time()
		start_dt = get_datetime(f"{occurrence_date} {start_time}")
		if original_end and original_end >= original_start:
			end_dt = start_dt + (original_end - original_start)
		else:
			end_dt = start_dt
	else:
		start_dt = get_datetime(f"{occurrence_date} 00:00:00")
		end_dt = start_dt

	return start_dt, end_dt
