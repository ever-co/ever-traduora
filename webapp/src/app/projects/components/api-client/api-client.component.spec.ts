import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ProjectClient } from '../../models/project-client';
import { ProjectRole } from '../../models/project-role';
import { ApiClientComponent } from './api-client.component';

describe('ApiClientComponent', () => {
  const render = (): ComponentFixture<ApiClientComponent> => {
    TestBed.configureTestingModule({ declarations: [ApiClientComponent], schemas: [NO_ERRORS_SCHEMA] });
    const fixture = TestBed.createComponent(ApiClientComponent);
    const client = new ProjectClient();
    client.id = 'c1';
    client.name = 'CI pipeline';
    client.role = ProjectRole.Viewer;
    fixture.componentInstance.projectClient = client;
    fixture.componentInstance.canEdit = true;
    fixture.detectChanges();
    return fixture;
  };

  it('names the role menu button after the API client and its role, and gives it no id that every row would repeat', () => {
    const fixture = render();
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('button[ngbDropdownToggle]');

    expect(toggle).not.toBeNull();
    expect(toggle.textContent.trim()).toBe('Viewer');
    expect(toggle.getAttribute('aria-label')).toBe('Change role of CI pipeline, now Viewer');
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.hasAttribute('id')).toBeFalse();
    expect(fixture.nativeElement.querySelector('#roleSelect')).toBeNull();
  });
});
