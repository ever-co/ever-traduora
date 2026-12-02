import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ProjectInvite } from '../../models/project-invite';
import { ProjectRole } from '../../models/project-role';
import { TeamInviteComponent } from './team-invite.component';

describe('TeamInviteComponent', () => {
  const render = (): ComponentFixture<TeamInviteComponent> => {
    TestBed.configureTestingModule({ declarations: [TeamInviteComponent], schemas: [NO_ERRORS_SCHEMA] });
    const fixture = TestBed.createComponent(TeamInviteComponent);
    const invite = new ProjectInvite();
    invite.id = 'i1';
    invite.email = 'grace@example.com';
    invite.role = ProjectRole.Admin;
    fixture.componentInstance.invite = invite;
    fixture.componentInstance.canEdit = true;
    fixture.detectChanges();
    return fixture;
  };

  it('names the role menu button after the invited e-mail and its role, and gives it no id that every row would repeat', () => {
    const fixture = render();
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('button[ngbDropdownToggle]');

    expect(toggle).not.toBeNull();
    expect(toggle.textContent.trim()).toBe('Admin');
    expect(toggle.getAttribute('aria-label')).toBe('Change role of grace@example.com, now Admin');
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.hasAttribute('id')).toBeFalse();
    expect(fixture.nativeElement.querySelector('#roleSelect')).toBeNull();
  });
});
